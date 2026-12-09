"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { bookWithCard, normalizeCode } from "@/lib/gifts";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";

export type CodeState = { error?: string } | null;
export type BookState = { error?: string; ok?: string } | null;
const s = (f: FormData, k: string, max = 300) => { const v = String(f.get(k) ?? "").trim(); return v ? v.slice(0, max) : null; };

export async function openByCode(_: CodeState, f: FormData): Promise<CodeState> {
  const lim = await rateLimit(`gift-code:${(await requestInfo()).ip}`, 10, 60 * 60e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const g = await db.giftCard.findUnique({ where: { code: normalizeCode(s(f, "code", 30) ?? "") } });
  if (!g) return { error: "Code inconnu. Vérifiez-le (il commence par CAD-) ou contactez-nous." };
  redirect(`/bon/${g.token}`);
}

export async function bookSession(token: string, _: BookState, f: FormData): Promise<BookState> {
  const lim = await rateLimit(`gift-book:${(await requestInfo()).ip}`, 15, 60 * 60e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const g = await db.giftCard.findUnique({ where: { token } });
  if (!g) return { error: "Bon introuvable." };
  const name = s(f, "name", 120), email = s(f, "email", 160)?.toLowerCase() ?? null, phone = s(f, "phone", 30);
  if (!name || (!email && !phone)) return { error: "Indiquez votre nom et un e-mail ou un téléphone." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "E-mail invalide." };
  const sessionId = s(f, "sessionId", 40), wishes = s(f, "wishes", 800);
  if (!sessionId && !wishes) return { error: g.mode === "DEMANDE" ? "Indiquez vos disponibilités." : "Choisissez une séance." };
  if (!f.get("health")) return { error: "Merci de cocher l'attestation de santé." };
  try { await bookWithCard(g.id, { sessionId, wishes, name, email, phone, message: s(f, "message", 600) }); }
  catch (e) { return { error: (e as Error).message }; }
  revalidatePath(`/bon/${token}`);
  return { ok: sessionId ? "C'est réservé !" : "Demande envoyée : nous vous recontactons très vite." };
}

/** Changement de séance : annulation jusqu'à 24 h avant. */
export async function cancelMyBooking(token: string, bookingId: string) {
  const b = await db.giftBooking.findFirst({ where: { id: bookingId, card: { token }, status: { in: ["DEMANDE", "CONFIRME"] } }, include: { card: true } });
  if (!b || (b.start && b.start.getTime() - Date.now() < 24 * 3600e3)) return;
  await db.giftBooking.update({ where: { id: b.id }, data: { status: "ANNULE" } });
  if (b.sessionId && b.card.memberId) await db.rsvp.deleteMany({ where: { sessionId: b.sessionId, memberId: b.card.memberId } });
  revalidatePath(`/bon/${token}`);
}
