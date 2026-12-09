import { randomBytes, randomInt } from "crypto";
import { db } from "./db";
import { getAsso } from "./association";
import { sendMail } from "./mail";
import { baseUrl } from "./urls";
import { notify } from "./notify";
import { syncPaymentEntry } from "./ledger";
import { date, eur, longDate, time } from "./format";

/**
 * Bons cadeaux de l'association : un cours d'essai, une carte de séances, un cours particulier…
 * Le bénéficiaire choisit ensuite une séance d'un cours (selon les places libres), ou propose ses dates.
 */

export const GIFT_STATUSES: Record<string, { label: string; color: string }> = {
  EN_ATTENTE: { label: "En attente de paiement", color: "bg-amber-100 text-amber-800" },
  ACTIF: { label: "Valable", color: "bg-emerald-100 text-emerald-700" },
  UTILISE: { label: "Utilisé", color: "bg-slate-100 text-slate-600" },
  ANNULE: { label: "Annulé", color: "bg-rose-100 text-rose-700" },
};
export const BOOKING_STATUSES: Record<string, { label: string; color: string }> = {
  DEMANDE: { label: "À fixer", color: "bg-amber-100 text-amber-800" },
  CONFIRME: { label: "Réservée", color: "bg-sky-100 text-sky-800" },
  FAIT: { label: "Séance faite", color: "bg-emerald-100 text-emerald-700" },
  ANNULE: { label: "Annulée", color: "bg-slate-100 text-slate-500" },
};

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newGiftCode() { const pick = (n: number) => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join(""); return `CAD-${pick(4)}-${pick(4)}`; }
export const newGiftToken = () => randomBytes(24).toString("base64url");
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^CAD/, "").replace(/^(.{4})(.{4}).*$/, "CAD-$1-$2");
export const isExpired = (c: { expiresAt: Date }) => c.expiresAt < new Date();
export const remaining = (c: { sessions: number; used: number }) => Math.max(0, c.sessions - c.used);
export const groupList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Séances ouvertes au bon : cours autorisés, à venir (6 semaines), non annulées, avec une place libre. */
export async function openSessions(groupIds: string) {
  const ids = groupList(groupIds);
  const now = new Date(Date.now() + 2 * 3600e3);
  const sessions = await db.session.findMany({
    where: { status: "PREVUE", start: { gte: now, lte: new Date(Date.now() + 42 * 864e5) }, groupId: { not: null }, group: { active: true, publicVisible: true, ...(ids.length ? { id: { in: ids } } : {}) } },
    orderBy: { start: "asc" },
    include: { group: { include: { facility: true, intervenant: { select: { name: true } }, _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } } } } },
  });
  const guests = await db.giftBooking.groupBy({ by: ["sessionId"], where: { status: "CONFIRME", sessionId: { in: sessions.map((s) => s.id) } }, _count: true });
  return sessions
    .map((s) => ({ ...s, taken: s.group!._count.enrollments + (guests.find((x) => x.sessionId === s.id)?._count ?? 0) }))
    .filter((s) => s.group!.capacity == null || s.taken < s.group!.capacity);
}

const admins = async () => (await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);

export async function sendGiftCard(cardId: string) {
  const g = await db.giftCard.findUniqueOrThrow({ where: { id: cardId } });
  const a = await getAsso();
  const link = `${baseUrl()}/bon/${g.token}`;
  const toRecipient = g.sendTo === "BENEFICIAIRE" && g.recipientEmail;
  const text = toRecipient
    ? `Bonjour ${g.recipientName},\n\n${g.buyerName} vous offre « ${g.title} » avec ${a.name} !${g.message ? `\n\n« ${g.message} »` : ""}\n\nChoisissez votre séance ici :\n${link}\n\nCode du bon : ${g.code} · valable jusqu'au ${date(g.expiresAt)}.\nVenez avec une tenue souple, nous prêtons les tapis.\n\nÀ très bientôt,\n${a.name}`
    : `Bonjour ${g.buyerName.split(" ")[0]},\n\nMerci ! Voici le bon cadeau « ${g.title} » pour ${g.recipientName}.\n\nÀ imprimer ou à transférer : ${link}\n\nCode du bon : ${g.code} · valable jusqu'au ${date(g.expiresAt)}.\nLe bénéficiaire choisit sa séance en ligne avec ce code.\n\n${a.name}`;
  const r = await sendMail({ to: toRecipient ? g.recipientEmail! : g.buyerEmail, subject: toRecipient ? `🎁 ${g.buyerName} vous offre une séance de yoga` : `🎁 Votre bon cadeau ${g.code}`, text });
  if (r.status !== "ERREUR") await db.giftCard.update({ where: { id: g.id }, data: { sentAt: new Date() } });
  return r;
}

/** Bon réglé (au bureau ou en ligne) : valable, écriture en comptabilité, envoi. Idempotent. */
export async function activateGiftCard(cardId: string, method: string, extra: { externalRef?: string; reference?: string } = {}) {
  // statut + paiement ensemble : jamais un bon « réglé » sans recette enregistrée
  const res = await db.$transaction(async (tx) => {
    const upd = await tx.giftCard.updateMany({ where: { id: cardId, status: "EN_ATTENTE" }, data: { status: "ACTIF", paidAt: new Date(), method } });
    if (!upd.count) return null;
    const g = await tx.giftCard.findUniqueOrThrow({ where: { id: cardId } });
    return { g, pay: await tx.payment.create({ data: { giftCardId: g.id, label: `Bon cadeau ${g.code} — ${g.title}`, amount: g.amount, method, paidAt: new Date(), reference: extra.reference ?? null, externalRef: extra.externalRef ?? null, token: randomBytes(18).toString("base64url") } }) };
  });
  if (!res) return false;
  const { g, pay } = res;
  await syncPaymentEntry(pay.id);
  await sendGiftCard(g.id);
  await notify(await admins(), { type: "SYSTEM", title: `🎁 Bon cadeau réglé : ${g.title}`, body: `${g.buyerName} pour ${g.recipientName} · ${eur(g.amount)}`, link: `/gestion/bons-cadeaux/${g.id}` });
  return true;
}

/** Fiche du bénéficiaire (pour qu'il apparaisse dans le pointage de sa séance). */
async function memberFor(g: { id: string; memberId: string | null }, name: string, email: string | null, phone: string | null) {
  if (g.memberId) return g.memberId;
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = (rest.join(" ") || first).toUpperCase();
  const ex = email ? await db.member.findFirst({ where: { email: { equals: email, mode: "insensitive" }, firstName: { equals: first, mode: "insensitive" } } }) : null;
  const id = ex?.id ?? (await db.member.create({ data: { firstName: first, lastName: last, email, phone, tags: "bon cadeau", notes: "Venu(e) avec un bon cadeau." } })).id;
  await db.giftCard.update({ where: { id: g.id }, data: { memberId: id } });
  return id;
}

/** Réservation d'une séance de cours (ou demande de dates pour un cours particulier). */
export async function bookWithCard(cardId: string, input: { sessionId?: string | null; wishes?: string | null; name: string; email: string | null; phone: string | null; message: string | null }) {
  const g = await db.giftCard.findUniqueOrThrow({ where: { id: cardId }, include: { bookings: { where: { status: { in: ["DEMANDE", "CONFIRME"] } } } } });
  if (g.status !== "ACTIF") throw new Error(g.status === "EN_ATTENTE" ? "Ce bon n'est pas encore réglé." : "Ce bon n'est plus valable.");
  if (isExpired(g)) throw new Error("Ce bon a expiré : contactez-nous, nous trouverons une solution.");
  if (g.bookings.length >= remaining(g)) throw new Error("Toutes les séances de ce bon sont déjà réservées.");
  if (!g.recipientEmail && input.email) await db.giftCard.update({ where: { id: g.id }, data: { recipientEmail: input.email } });
  const a = await getAsso();
  if (input.sessionId) {
    if (g.bookings.some((b) => b.sessionId === input.sessionId)) throw new Error("Vous êtes déjà inscrit(e) à cette séance.");
    const s = (await openSessions(g.groupIds)).find((x) => x.id === input.sessionId);
    if (!s) throw new Error("Cette séance est complète ou n'est plus disponible : choisissez-en une autre.");
    const memberId = await memberFor(g, input.name, input.email, input.phone);
    const b = await db.giftBooking.create({ data: { cardId: g.id, sessionId: s.id, status: "CONFIRME", start: s.start, name: input.name, email: input.email, phone: input.phone, message: input.message } });
    await db.rsvp.upsert({ where: { sessionId_memberId: { sessionId: s.id, memberId } }, update: { answer: "OUI" }, create: { sessionId: s.id, memberId, answer: "OUI" } });
    await notify([s.group!.intervenantId, ...(await admins())], { type: "EVENT", title: `🎁 Invité(e) avec un bon cadeau : ${input.name}`, body: `${s.group!.name}, ${longDate(s.start)} à ${time(s.start)}`, link: "/gestion/bons-cadeaux" });
    if (input.email) await sendMail({ to: input.email, subject: `C'est réservé : ${s.group!.name}, ${longDate(s.start)}`, text: `Bonjour ${input.name.split(" ")[0]},\n\nVotre place est réservée : ${s.group!.name}, ${longDate(s.start)} à ${time(s.start)}${s.group!.facility ? `, ${s.group!.facility.name}${s.group!.facility.address ? ` (${s.group!.facility.address}${s.group!.facility.city ? `, ${s.group!.facility.city}` : ""})` : ""}` : ""}.\nArrivez 10 minutes avant, en tenue souple ; les tapis sont prêtés.\n\nChanger de séance : ${baseUrl()}/bon/${g.token}\n\nÀ très bientôt,\n${a.name}` });
    return b;
  }
  const b = await db.giftBooking.create({ data: { cardId: g.id, status: "DEMANDE", wishes: input.wishes, name: input.name, email: input.email, phone: input.phone, message: input.message } });
  await notify(await admins(), { type: "SYSTEM", title: `🎁 Demande de rendez-vous : ${g.title}`, body: `${input.name} : ${input.wishes ?? ""}`.slice(0, 200), link: `/gestion/bons-cadeaux/${g.id}` });
  return b;
}

/** Séance faite : une séance du bon est consommée (au pointage, ou à la main). */
export async function consumeBooking(bookingId: string) {
  const b = await db.giftBooking.updateMany({ where: { id: bookingId, status: { in: ["CONFIRME", "DEMANDE"] } }, data: { status: "FAIT" } });
  if (!b.count) return;
  const row = await db.giftBooking.findUniqueOrThrow({ where: { id: bookingId } });
  const g = await db.giftCard.update({ where: { id: row.cardId }, data: { used: { increment: 1 } } });
  if (g.used >= g.sessions) await db.giftCard.update({ where: { id: g.id }, data: { status: "UTILISE" } });
}

/** Pointage corrigé (présent -> absent) : la séance du bon est rendue. */
export async function releaseBooking(sessionId: string, memberId: string) {
  const b = await db.giftBooking.findFirst({ where: { sessionId, status: "FAIT", card: { memberId } } });
  if (!b) return;
  const r = await db.giftBooking.updateMany({ where: { id: b.id, status: "FAIT" }, data: { status: "CONFIRME" } });
  if (!r.count) return;
  const g = await db.giftCard.update({ where: { id: b.cardId }, data: { used: { decrement: 1 } } });
  if (g.status === "UTILISE" && g.used < g.sessions) await db.giftCard.update({ where: { id: g.id }, data: { status: "ACTIF" } });
}

/** Séances annulées (annulation, fermeture) : les invités avec un bon sont libérés et prévenus pour choisir une autre date. */
export async function releaseCancelledSessions(sessionIds: string[]) {
  if (!sessionIds.length) return 0;
  const list = await db.giftBooking.findMany({ where: { sessionId: { in: sessionIds }, status: "CONFIRME" }, include: { card: true } });
  const sessions = await db.session.findMany({ where: { id: { in: [...new Set(list.map((b) => b.sessionId!))] } }, include: { group: true } });
  for (const b of list) {
    const se = sessions.find((x) => x.id === b.sessionId);
    await db.giftBooking.update({ where: { id: b.id }, data: { status: "ANNULE" } });
    if (b.card.memberId && b.sessionId) await db.rsvp.deleteMany({ where: { sessionId: b.sessionId, memberId: b.card.memberId } });
    if (b.email && se) await sendMail({ to: b.email, subject: `Séance annulée : ${se.group?.name ?? "cours"}, ${longDate(se.start)}`, text: `Bonjour ${b.name.split(" ")[0]},\n\nLa séance ${se.group?.name ?? ""} du ${longDate(se.start)} à ${time(se.start)} est annulée. Votre bon reste valable : choisissez une autre date ici :\n${baseUrl()}/bon/${b.card.token}` });
  }
  return list.length;
}
