"use server";
import { db } from "@/lib/db";
import { bool, s } from "@/lib/forms";
import { getAsso } from "@/lib/association";
import { longDate, time } from "@/lib/format";
import { notify } from "@/lib/notify";
import { sendMail } from "@/lib/mail";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";
import { FORUM_NOTE } from "@/lib/forum";

export type Res = { error?: string; ok?: string } | null;

/** Séances ouvertes à l'essai : cours publics (hors sport santé), à venir, non annulés, avec de la place. */
export async function trialSessions(days = 21) {
  const now = new Date();
  const sessions = await db.session.findMany({
    where: { status: "PREVUE", start: { gte: new Date(+now + 2 * 3600e3), lte: new Date(+now + days * 864e5) }, group: { active: true, publicVisible: true, apa: false } },
    orderBy: { start: "asc" }, take: 60,
    include: { group: { include: { facility: { select: { name: true, city: true } }, intervenant: { select: { name: true } }, _count: { select: { enrollments: { where: { status: "ACTIF" } } } } } } },
  });
  return sessions.map((x) => ({ ...x, full: x.group!.capacity != null && x.group!._count.enrollments >= x.group!.capacity }));
}

/** Réservation d'un cours d'essai : fiche contact (sans adhésion), inscription « essai » au cours, réponse « je viens ». */
export async function bookTrial(_: Res, f: FormData): Promise<Res> {
  const { ip } = await requestInfo();
  const rl = await rateLimit(`trial:${ip}`, 6, 3600_000);
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  if (s(f, "website")) return { error: "Erreur." }; // pot de miel anti-robots
  const firstName = s(f, "firstName", 80), lastName = s(f, "lastName", 80)?.toUpperCase(), email = s(f, "email", 160)?.toLowerCase(), phone = s(f, "phone", 30);
  if (!firstName || !lastName || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Indiquez votre prénom, votre nom et une adresse e-mail valide." };
  if (!bool(f, "rgpd")) return { error: "Merci d'accepter que l'association conserve vos coordonnées pour ce cours d'essai." };
  const se = (await trialSessions(60)).find((x) => x.id === s(f, "sessionId"));
  if (!se) return { error: "Cette séance n'est plus disponible : choisissez-en une autre." };
  if (se.full) return { error: "Ce cours est complet : choisissez une autre séance." };
  const g = se.group!;
  const fromForum = s(f, "origine") === "forum";
  let m = await db.member.findFirst({ where: { email, firstName: { equals: firstName, mode: "insensitive" }, archived: false } });
  if (!m) m = await db.member.create({ data: { firstName, lastName, email, phone, notes: `Cours d'essai réservé en ligne${fromForum ? ` · ${FORUM_NOTE}` : ""}` } });
  const enr = await db.enrollment.findUnique({ where: { memberId_groupId: { memberId: m.id, groupId: g.id } } });
  if (enr?.status === "ACTIF") return { error: "Vous êtes déjà inscrit(e) à ce cours : à bientôt sur le tapis !" };
  if (!enr) await db.enrollment.create({ data: { memberId: m.id, groupId: g.id, status: "ESSAI" } });
  else if (enr.status !== "ESSAI") await db.enrollment.update({ where: { id: enr.id }, data: { status: "ESSAI" } });
  await db.rsvp.upsert({ where: { sessionId_memberId: { sessionId: se.id, memberId: m.id } }, update: { answer: "OUI" }, create: { sessionId: se.id, memberId: m.id, answer: "OUI" } });
  const a = await getAsso();
  const when = `${longDate(se.start)} à ${time(se.start)}`;
  const where = [g.facility?.name, g.facility?.city].filter(Boolean).join(", ");
  const staff = (await db.user.findMany({ where: { active: true, OR: [{ role: "ADMIN" }, { id: g.intervenantId ?? "" }] }, select: { id: true } })).map((u) => u.id);
  await notify(staff, { type: "EVENT", title: `Cours d'essai : ${firstName} ${lastName}, ${g.name} ${when}`, body: [phone, email, fromForum ? "venu(e) par le forum" : null].filter(Boolean).join(", "), link: `/gestion/adherents/${m.id}` });
  await sendMail({ to: email, replyTo: a.email || null, subject: `${a.name} : votre cours d'essai ${when}`, text: `Bonjour ${firstName},\n\nVotre cours d'essai est réservé :\n${g.name}, ${when}${where ? `\n${where}` : ""}${g.intervenant ? `\nAvec ${g.intervenant.name.split(" ")[0]}` : ""}\n\nVenez avec une tenue confortable ; nous prêtons les tapis. Arrivez 5 minutes en avance pour faire connaissance.\nUn empêchement ? Répondez simplement à ce message.\n\nÀ bientôt,\n${a.name}` }).catch((e) => console.error("mail essai", e));
  return { ok: `C'est réservé : ${g.name}, ${when}. Un e-mail de confirmation vous a été envoyé.` };
}
