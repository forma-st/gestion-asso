"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { newGiftCode, newGiftToken } from "@/lib/gifts";
import { createCheckout, isHelloAssoConfigured } from "@/lib/helloasso";
import { notify } from "@/lib/notify";
import { eur } from "@/lib/format";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";

export type BuyState = { error?: string } | null;
const s = (f: FormData, k: string, max = 300) => { const v = String(f.get(k) ?? "").trim(); return v ? v.slice(0, max) : null; };
const emailOk = (e: string | null) => !!e && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

/** Achat d'un bon cadeau sur le site : HelloAsso, ou règlement au bureau / par virement. */
export async function buyGift(_: BuyState, f: FormData): Promise<BuyState> {
  if (s(f, "website")) return { error: "Erreur." };
  const lim = await rateLimit(`gift-buy:${(await requestInfo()).ip}`, 8, 60 * 60e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const t = await db.giftTemplate.findFirst({ where: { id: s(f, "templateId") ?? "", active: true } });
  if (!t) return { error: "Choisissez un bon cadeau." };
  const buyerName = s(f, "buyerName", 120), buyerEmail = s(f, "buyerEmail", 160)?.toLowerCase() ?? null, recipientName = s(f, "recipientName", 120);
  const recipientEmail = s(f, "recipientEmail", 160)?.toLowerCase() ?? null;
  if (!buyerName || !emailOk(buyerEmail) || !recipientName) return { error: "Indiquez votre nom, votre e-mail et le prénom de la personne gâtée." };
  const sendTo = s(f, "sendTo") === "BENEFICIAIRE" ? "BENEFICIAIRE" : "ACHETEUR";
  if (sendTo === "BENEFICIAIRE" && !emailOk(recipientEmail)) return { error: "Indiquez l'e-mail du bénéficiaire, ou recevez le bon vous-même." };
  const expiresAt = new Date(); expiresAt.setMonth(expiresAt.getMonth() + t.validityMonths);
  let code = newGiftCode();
  while (await db.giftCard.findUnique({ where: { code } })) code = newGiftCode();
  const g = await db.giftCard.create({ data: { code, token: newGiftToken(), templateId: t.id, title: t.title, description: t.description, amount: t.price, mode: t.mode, groupIds: t.groupIds, sessions: t.sessions, buyerName, buyerEmail: buyerEmail!, buyerPhone: s(f, "buyerPhone", 30), recipientName, recipientEmail, message: s(f, "message", 600), sendTo, expiresAt, source: "SITE" } });
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify(admins.map((a) => a.id), { type: "SYSTEM", title: `🎁 Bon cadeau commandé : ${t.title}`, body: `${buyerName} pour ${recipientName} · ${eur(t.price)}`, link: `/gestion/bons-cadeaux/${g.id}` });
  if (s(f, "pay") === "HELLOASSO" && t.price > 0 && (await isHelloAssoConfigured())) {
    const [firstName, ...rest] = buyerName.split(" ");
    let url: string;
    try { url = (await createCheckout({ amount: t.price, label: `Bon cadeau — ${t.title}`, payer: { firstName, lastName: rest.join(" ") || firstName, email: buyerEmail! }, kind: "gift", id: g.id, backPath: `/cadeau/merci?b=${g.token}` })).url; }
    catch { redirect(`/cadeau/merci?b=${g.token}&paiement=erreur`); }
    redirect(url);
  }
  redirect(`/cadeau/merci?b=${g.token}`);
}
