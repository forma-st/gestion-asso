"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { fromParis } from "@/lib/format";
import { activateGiftCard, bookWithCard, consumeBooking, newGiftCode, newGiftToken, sendGiftCard } from "@/lib/gifts";

export type Res = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string, max = 300) => { const v = String(f.get(k) ?? "").trim(); return v ? v.slice(0, max) : null; };
const n = (f: FormData, k: string) => { const v = s(f, k); if (v == null) return null; const x = Number(v.replace(",", ".")); return Number.isFinite(x) ? x : null; };

export async function saveTemplate(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 120), price = n(f, "price");
  if (!title || price == null || price < 0) return { error: "Intitulé et prix requis." };
  const data = { title, description: s(f, "description", 600), price, sessions: Math.max(1, Math.min(30, Math.round(n(f, "sessions") ?? 1))), validityMonths: Math.max(1, Math.min(36, Math.round(n(f, "validityMonths") ?? 12))), mode: s(f, "mode") === "DEMANDE" ? "DEMANDE" : "COURS", groupIds: f.getAll("groupIds").map(String).join(","), emoji: s(f, "emoji", 8) ?? "🎁", color: /^#[0-9a-f]{6}$/i.test(s(f, "color") ?? "") ? s(f, "color")! : "#3f6f5e", position: Math.round(n(f, "position") ?? 0) };
  if (id) await db.giftTemplate.update({ where: { id }, data }); else await db.giftTemplate.create({ data });
  revalidatePath("/gestion/bons-cadeaux");
  return { ok: "Modèle enregistré." };
}
export async function toggleTemplate(id: string) {
  await requireAdmin();
  const t = await db.giftTemplate.findUniqueOrThrow({ where: { id } });
  await db.giftTemplate.update({ where: { id }, data: { active: !t.active } });
  revalidatePath("/gestion/bons-cadeaux");
}

/** Vente au bureau (forum des associations, cours, téléphone). */
export async function sellGift(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const t = await db.giftTemplate.findUnique({ where: { id: s(f, "templateId") ?? "" } });
  if (!t) return { error: "Choisissez un modèle." };
  const buyerName = s(f, "buyerName", 120), buyerEmail = s(f, "buyerEmail", 160)?.toLowerCase(), recipientName = s(f, "recipientName", 120);
  if (!buyerName || !buyerEmail || !recipientName) return { error: "Acheteur (nom, e-mail) et bénéficiaire requis." };
  const expiresAt = new Date(); expiresAt.setMonth(expiresAt.getMonth() + t.validityMonths);
  let code = newGiftCode();
  while (await db.giftCard.findUnique({ where: { code } })) code = newGiftCode();
  const g = await db.giftCard.create({ data: { code, token: newGiftToken(), templateId: t.id, title: t.title, description: t.description, amount: n(f, "price") ?? t.price, mode: t.mode, groupIds: t.groupIds, sessions: t.sessions, buyerName, buyerEmail, recipientName, recipientEmail: s(f, "recipientEmail", 160)?.toLowerCase() ?? null, message: s(f, "message", 600), sendTo: s(f, "sendTo") === "BENEFICIAIRE" ? "BENEFICIAIRE" : "ACHETEUR", expiresAt, source: "BUREAU" } });
  const method = s(f, "method");
  if (method) await activateGiftCard(g.id, method, { reference: s(f, "reference", 60) ?? undefined });
  redirect(`/gestion/bons-cadeaux/${g.id}`);
}

export async function markGiftPaid(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const ok = await activateGiftCard(id, s(f, "method") ?? "CHEQUE", { reference: s(f, "reference", 60) ?? undefined });
  revalidatePath(`/gestion/bons-cadeaux/${id}`);
  return ok ? { ok: "Règlement enregistré en comptabilité : le bon est valable et vient d'être envoyé." } : { error: "Ce bon est déjà réglé." };
}
export async function resendGift(id: string) { await requireAdmin(); await sendGiftCard(id); revalidatePath(`/gestion/bons-cadeaux/${id}`); }
export async function extendGift(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const d = s(f, "until");
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { error: "Date invalide." };
  await db.giftCard.update({ where: { id }, data: { expiresAt: fromParis(d, "23:59") } });
  revalidatePath(`/gestion/bons-cadeaux/${id}`);
  return { ok: "Validité prolongée." };
}
export async function cancelGift(id: string) {
  await requireAdmin();
  const g = await db.giftCard.update({ where: { id }, data: { status: "ANNULE" }, include: { bookings: { where: { status: { in: ["DEMANDE", "CONFIRME"] } } } } });
  await db.giftBooking.updateMany({ where: { cardId: id, status: { in: ["DEMANDE", "CONFIRME"] } }, data: { status: "ANNULE" } });
  if (g.memberId) await db.rsvp.deleteMany({ where: { memberId: g.memberId, sessionId: { in: g.bookings.map((b) => b.sessionId).filter((x): x is string => !!x) } } });
  revalidatePath(`/gestion/bons-cadeaux/${id}`);
}

/** Inscription faite par le bureau (bénéficiaire qui appelle ou vient au cours). */
export async function bookForRecipient(cardId: string, _: Res, f: FormData): Promise<Res> {
  await requireStaff();
  const g = await db.giftCard.findUniqueOrThrow({ where: { id: cardId } });
  try { await bookWithCard(cardId, { sessionId: s(f, "sessionId"), wishes: null, name: g.recipientName, email: g.recipientEmail, phone: null, message: "Inscrit(e) par le bureau" }); }
  catch (e) { return { error: (e as Error).message }; }
  revalidatePath(`/gestion/bons-cadeaux/${cardId}`);
  return { ok: "Séance réservée : la personne apparaît dans le pointage." };
}

/** Demande de rendez-vous (cours particulier) : date fixée. */
export async function fixDate(bookingId: string, _: Res, f: FormData): Promise<Res> {
  await requireStaff();
  const d = s(f, "day"), h = s(f, "time");
  if (!d || !h) return { error: "Date et heure requises." };
  const b = await db.giftBooking.update({ where: { id: bookingId }, data: { status: "CONFIRME", start: fromParis(d, h) } });
  revalidatePath(`/gestion/bons-cadeaux/${b.cardId}`);
  return { ok: "Rendez-vous fixé." };
}
export async function markDone(bookingId: string) { await requireStaff(); await consumeBooking(bookingId); const b = await db.giftBooking.findUniqueOrThrow({ where: { id: bookingId } }); revalidatePath(`/gestion/bons-cadeaux/${b.cardId}`); }
export async function cancelBooking(bookingId: string) {
  await requireStaff();
  const b = await db.giftBooking.update({ where: { id: bookingId }, data: { status: "ANNULE" }, include: { card: true } });
  if (b.sessionId && b.card.memberId) await db.rsvp.deleteMany({ where: { sessionId: b.sessionId, memberId: b.card.memberId } });
  revalidatePath(`/gestion/bons-cadeaux/${b.cardId}`);
}
