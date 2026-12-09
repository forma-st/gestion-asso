import { db } from "./db";
import { getAsso } from "./association";
import { addPayment, refreshMembership } from "./memberships";
import { baseUrl } from "./urls";

/**
 * HelloAsso (API v5) : paiement en ligne gratuit pour l'association (contribution volontaire du payeur).
 * Variables : HELLOASSO_CLIENT_ID, HELLOASSO_CLIENT_SECRET, HELLOASSO_SANDBOX=1 pour l'environnement de test.
 * Identifiant de l'organisation : Réglages › Association › « Identifiant HelloAsso ».
 */
const API = () => (process.env.HELLOASSO_SANDBOX ? "https://api.helloasso-sandbox.com" : "https://api.helloasso.com");
export const isHelloAssoConfigured = async () => Boolean(process.env.HELLOASSO_CLIENT_ID && process.env.HELLOASSO_CLIENT_SECRET && (await getAsso()).helloassoSlug);

let cached: { token: string; exp: number } | null = null;
async function token() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const r = await fetch(`${API()}/oauth2/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.HELLOASSO_CLIENT_ID!, client_secret: process.env.HELLOASSO_CLIENT_SECRET! }) });
  if (!r.ok) throw new Error(`HelloAsso : authentification refusée (${r.status})`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API()}/v5${path}`, { ...init, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!r.ok) throw new Error(`HelloAsso ${path} : ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json() as Promise<T>;
}

/** Crée un paiement HelloAsso (checkout) et renvoie l'URL vers laquelle rediriger le payeur. */
export async function createCheckout(p: { amount: number; label: string; payer: { firstName: string; lastName: string; email: string }; kind: "membership" | "registration" | "gift"; id: string; backPath: string }) {
  const a = await getAsso();
  const res = await api<{ id: number; redirectUrl: string }>(`/organizations/${a.helloassoSlug}/checkout-intents`, {
    method: "POST",
    body: JSON.stringify({
      totalAmount: Math.round(p.amount * 100), initialAmount: Math.round(p.amount * 100), itemName: p.label.slice(0, 250),
      backUrl: `${baseUrl()}${p.backPath}`, errorUrl: `${baseUrl()}${p.backPath}${p.backPath.includes("?") ? "&" : "?"}paiement=erreur`, returnUrl: `${baseUrl()}/paiement/retour?k=${p.kind}&id=${p.id}`,
      containsDonation: false, payer: p.payer, metadata: { kind: p.kind, id: p.id },
    }),
  });
  return { checkoutId: String(res.id), url: res.redirectUrl };
}

type Intent = { id: number; metadata?: { kind?: string; id?: string }; order?: { id: number; payments?: { id: number; amount: number; state: string; date: string }[] } };

/**
 * Vérifie un paiement directement auprès de l'API (on ne fait jamais confiance au seul retour navigateur ni au webhook non signé)
 * puis l'enregistre : adhésion validée, inscription payée, écriture comptable. Idempotent.
 */
export async function confirmCheckout(checkoutId: string) {
  const a = await getAsso();
  const it = await api<Intent>(`/organizations/${a.helloassoSlug}/checkout-intents/${checkoutId}`);
  const paid = it.order?.payments?.filter((x) => ["Authorized", "Processed", "Registered"].includes(x.state)) ?? [];
  if (!paid.length || !it.metadata?.id) return { ok: false as const };
  for (const pay of paid) {
    const ref = `HA:${pay.id}`;
    if (await db.payment.findFirst({ where: { externalRef: ref } })) continue;
    // verrou : la page de retour et le webhook arrivent souvent à la même seconde
    const lock = `lock:${ref}`;
    try { await db.setting.create({ data: { key: lock, value: new Date().toISOString() } }); } catch { continue; }
    try {
    const amount = pay.amount / 100;
    if (it.metadata.kind === "membership") {
      const m = await db.membership.findUnique({ where: { id: it.metadata.id } });
      if (!m) continue;
      if (m.status === "PREINSCRIPTION") await db.membership.update({ where: { id: m.id }, data: { status: "EN_ATTENTE" } });
      await addPayment({ membershipId: m.id, label: "Adhésion en ligne", amount, method: "HELLOASSO", reference: `commande ${it.order?.id}`, paidAt: new Date(pay.date), externalRef: ref });
      await refreshMembership(m.id);
    } else if (it.metadata.kind === "gift") {
      const { activateGiftCard } = await import("./gifts");
      await activateGiftCard(it.metadata.id, "HELLOASSO", { externalRef: ref, reference: `commande ${it.order?.id}` });
    } else {
      const r = await db.eventRegistration.findUnique({ where: { id: it.metadata.id }, include: { event: true } });
      if (!r) continue;
      await addPayment({ registrationId: r.id, memberId: r.memberId, label: r.event.title, amount, method: "HELLOASSO", reference: `commande ${it.order?.id}`, paidAt: new Date(pay.date), externalRef: ref });
    }
    } catch (e) { await db.setting.delete({ where: { key: lock } }).catch(() => {}); throw e; }
  }
  return { ok: true as const, kind: it.metadata.kind, id: it.metadata.id };
}
