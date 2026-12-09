import { redirect } from "next/navigation";
import { confirmCheckout } from "@/lib/helloasso";
import { db } from "@/lib/db";

/** Retour du payeur après HelloAsso : on vérifie le paiement auprès de l'API puis on affiche la confirmation. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const checkoutId = u.searchParams.get("checkoutIntentId");
  const code = u.searchParams.get("code");
  let ok = false;
  if (checkoutId && code === "succeeded") ok = (await confirmCheckout(checkoutId).catch(() => ({ ok: false }))).ok;
  // bon cadeau : retour sur la page de remerciement de la boutique
  if (u.searchParams.get("k") === "gift") {
    const g = await db.giftCard.findUnique({ where: { id: u.searchParams.get("id") ?? "" }, select: { token: true } });
    if (g) redirect(`/cadeau/merci?b=${g.token}&paiement=${ok ? "ok" : code === "succeeded" ? "verif" : "annule"}`);
  }
  const state = ok ? "ok" : code === "succeeded" ? "verif" : "annule";
  if (u.searchParams.get("k") === "registration") {
    const r = await db.eventRegistration.findUnique({ where: { id: u.searchParams.get("id") ?? "" }, select: { eventId: true } });
    if (r) redirect(`/evenements/${r.eventId}?paiement=${state}`);
  }
  redirect(ok ? "/adhesion/merci?paye=1" : `/adhesion/merci?paye=${code === "succeeded" ? "verif" : "0"}`);
}
