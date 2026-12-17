"use server";
import { calendarTokenFor } from "@/lib/agenda";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";

/** Réponse oui / non d'un adhérent à une séance (modifiable jusqu'au début du cours). */
export async function answerRsvp(sessionId: string, answer: "OUI" | "NON") {
  const u = await requireMember();
  if (!u.memberId || !["OUI", "NON"].includes(answer)) return;
  const s = await db.session.findUnique({ where: { id: sessionId } });
  if (!s || s.start < new Date() || s.status !== "PREVUE") return;
  const ok = s.groupId && (await db.enrollment.findFirst({ where: { groupId: s.groupId, memberId: u.memberId, status: { in: ["ACTIF", "ESSAI"] } } }));
  if (!ok) return;
  const before = await db.rsvp.findUnique({ where: { sessionId_memberId: { sessionId, memberId: u.memberId } }, select: { answer: true } });
  await db.rsvp.upsert({ where: { sessionId_memberId: { sessionId, memberId: u.memberId } }, update: { answer }, create: { sessionId, memberId: u.memberId, answer } });
  if (answer === "NON" && before?.answer !== "NON") await placeFreed(s.groupId!, sessionId, s.start, u.memberId).catch(() => {});
  revalidatePath("/espace");
}

/** Cours complet avec liste d'attente : quand un inscrit se désiste, l'intervenant et le bureau sont prévenus
 *  qu'une place est libre pour cette séance, avec les personnes en attente à contacter. */
async function placeFreed(groupId: string, sessionId: string, start: Date, memberId: string) {
  const g = await db.group.findUnique({
    where: { id: groupId },
    select: { name: true, capacity: true, intervenantId: true, _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } }, enrollments: { where: { status: "ATTENTE" }, orderBy: { createdAt: "asc" }, take: 5, select: { member: { select: { firstName: true, lastName: true, phone: true } } } } },
  });
  if (!g?.capacity || g._count.enrollments < g.capacity || !g.enrollments.length) return;
  const [who, admins] = await Promise.all([
    db.member.findUnique({ where: { id: memberId }, select: { firstName: true, lastName: true } }),
    db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } }),
  ]);
  const { notify } = await import("@/lib/notify");
  const day = start.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
  const waiting = g.enrollments.map((e) => `${e.member.firstName} ${e.member.lastName}${e.member.phone ? ` (${e.member.phone})` : ""}`).join(", ");
  await notify([g.intervenantId, ...admins.map((a) => a.id)], {
    type: "EVENT",
    title: `Place libre : ${g.name}, ${day}`,
    body: `${who ? `${who.firstName} ${who.lastName}` : "Un inscrit"} ne vient pas. En liste d'attente : ${waiting}.`,
    link: `/pointage?s=${sessionId}`,
  });
}

export type Res = { error?: string; ok?: string } | null;

/** L'adhérent met à jour ses coordonnées et son document de santé. */
export async function updateMyProfile(_: Res, f: FormData): Promise<Res> {
  const u = await requireMember();
  if (!u.memberId) return { error: "Compte non relié à une fiche." };
  const { s, bool } = await import("@/lib/forms");
  const data = { phone: s(f, "phone", 30), address: s(f, "address", 200), postalCode: s(f, "postalCode", 10), city: s(f, "city", 80), emergencyName: s(f, "emergencyName", 120), emergencyPhone: s(f, "emergencyPhone", 30), imageConsent: bool(f, "imageConsent") };
  await db.member.update({ where: { id: u.memberId }, data });
  const file = f.get("healthFile");
  if (file instanceof File && file.size) {
    const { deleteStored, storeFile } = await import("@/lib/storage");
    try { const prev = (await db.member.findUnique({ where: { id: u.memberId }, select: { healthDocUrl: true } }))?.healthDocUrl; await db.member.update({ where: { id: u.memberId }, data: { healthDocUrl: await storeFile("sante", file), healthDocAt: new Date() } }); await deleteStored([prev]); } catch (e) { return { error: (e as Error).message }; }
  }
  if (bool(f, "healthAttest")) await db.member.update({ where: { id: u.memberId }, data: { healthDocAt: new Date() } });
  revalidatePath("/espace/profil");
  return { ok: "Informations mises à jour." };
}

/** Demande d'effacement (RGPD) : le bureau est prévenu et traite la demande. */
export async function requestErasure(): Promise<void> {
  const u = await requireMember();
  const { notify } = await import("@/lib/notify");
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify(admins.map((a) => a.id), { type: "SYSTEM", title: `Demande d'effacement des données : ${u.name}`, body: "À traiter sous un mois (RGPD, art. 17).", link: u.memberId ? `/gestion/adherents/${u.memberId}` : null });
  revalidatePath("/espace/profil");
}

/** Nouveau lien d'abonnement à l'agenda (l'ancien cesse de fonctionner, s'il a été partagé par erreur). */
export async function renewCalendarLink(): Promise<void> {
  const u = await requireMember();
  await calendarTokenFor(u.id, true);
  revalidatePath("/espace/agenda");
  revalidatePath("/gestion/planning");
}

/** Compte du bureau ou d'un intervenant qui est aussi adhérent : relie le compte à la fiche portant la même adresse e-mail. */
export async function linkMyMember(_: { error?: string; ok?: string } | null): Promise<{ error?: string; ok?: string } | null> {
  const u = await requireMember();
  if (u.memberId) return { ok: "Déjà relié." };
  const found = await db.member.findMany({ where: { email: { equals: u.email, mode: "insensitive" }, archived: false, user: null }, take: 2 });
  if (found.length !== 1) return { error: found.length ? "Plusieurs fiches portent votre adresse e-mail : demandez au bureau de choisir la bonne." : `Aucune fiche adhérent avec l'adresse ${u.email}. Créez-la dans Adhérents (même adresse e-mail), puis revenez ici.` };
  await db.user.update({ where: { id: u.id }, data: { memberId: found[0].id } });
  revalidatePath("/espace", "layout");
  return { ok: `Compte relié à la fiche de ${found[0].firstName} ${found[0].lastName}.` };
}
