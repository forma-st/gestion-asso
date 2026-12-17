"use server";
import { releaseCancelledSessions } from "@/lib/gifts";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canMark } from "@/lib/pointage";
import { requireAdmin, requireGroupManager, requireSessionManager, requireStaff } from "@/lib/auth";
import { bool, dayOk, hmOk, num, s } from "@/lib/forms";
import { date, fromParis, time } from "@/lib/format";
import { generateSessions } from "@/lib/sessions";
import { notify } from "@/lib/notify";
import { applyCard } from "@/lib/cards";
import { sendMails } from "@/lib/mail";
import { getAsso } from "@/lib/association";
import { syncGroupChannel } from "@/lib/channels";

export type Res = { error?: string; ok?: string } | null;

export async function saveGroup(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const name = s(f, "name", 100), weekday = num(f, "weekday"), startTime = s(f, "startTime"), endTime = s(f, "endTime"), seasonId = s(f, "seasonId");
  if (!name || !weekday || !hmOk(startTime) || !hmOk(endTime) || !seasonId) return { error: "Nom, saison, jour et horaires obligatoires." };
  if (endTime! <= startTime!) return { error: "L'heure de fin doit suivre l'heure de début." };
  const data = { name, seasonId, weekday, startTime: startTime!, endTime: endTime!, activity: s(f, "activity", 60) ?? "Yoga", level: s(f, "level", 60), description: s(f, "description", 2000), intervenantId: s(f, "intervenantId"), facilityId: s(f, "facilityId"), capacity: num(f, "capacity"), color: s(f, "color", 9) ?? "#3f6f5e", publicVisible: bool(f, "publicVisible"), apa: f.get("apa") === "1" };
  let gid = id;
  if (id) {
    const before = await db.group.findUniqueOrThrow({ where: { id } });
    await db.group.update({ where: { id }, data });
    // horaire modifié : les séances futures sans pointage sont recréées
    if (before.weekday !== data.weekday || before.startTime !== data.startTime || before.endTime !== data.endTime) {
      await db.session.deleteMany({ where: { groupId: id, start: { gt: new Date() }, attendances: { none: {} } } });
      await generateSessions(id);
    }
  } else {
    gid = (await db.group.create({ data })).id;
    await generateSessions(gid);
  }
  await syncGroupChannel(gid!);
  revalidatePath("/gestion/groupes");
  revalidatePath("/gestion/sport-sante/creneaux");
  if (!id) redirect(data.apa ? `/gestion/sport-sante/creneaux/${gid}` : `/gestion/groupes/${gid}`);
  return { ok: "Cours enregistré." };
}

export async function toggleGroup(id: string) {
  await requireAdmin();
  const g = await db.group.findUniqueOrThrow({ where: { id } });
  await db.group.update({ where: { id }, data: { active: !g.active } });
  if (g.active) await db.session.deleteMany({ where: { groupId: id, start: { gt: new Date() }, attendances: { none: {} }, rsvps: { none: {} } } });
  else await generateSessions(id);
  revalidatePath("/gestion/groupes");
}

export async function regenerate(id: string) {
  await requireAdmin();
  await generateSessions(id);
  revalidatePath(`/gestion/groupes/${id}`);
}

/** Inscription rapide de plusieurs adhérents à un cours. */
export async function addToGroup(groupId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin(); // choisir parmi toutes les fiches : réservé au bureau (un intervenant ne voit que ses inscrits)
  const ids = f.getAll("memberId").map(String).filter(Boolean);
  if (!ids.length) return { error: "Choisissez un adhérent." };
  for (const memberId of ids) await db.enrollment.upsert({ where: { memberId_groupId: { memberId, groupId } }, update: { status: s(f, "status") ?? "ACTIF" }, create: { memberId, groupId, status: s(f, "status") ?? "ACTIF" } });
  await syncGroupChannel(groupId);
  revalidatePath(`/gestion/groupes/${groupId}`);
  return { ok: "Ajouté." };
}

/** Participant d'un cours facturé à un client (autre association, entreprise…) : fiche rattachée au client, sans adhésion. */
export async function addParticipant(groupId: string, _: Res, f: FormData): Promise<Res> {
  await requireGroupManager(groupId);
  const firstName = s(f, "firstName", 80), lastName = s(f, "lastName", 80)?.toUpperCase();
  if (!firstName || !lastName) return { error: "Prénom et nom requis." };
  const clientId = s(f, "clientId") ?? (await db.billingContract.findFirst({ where: { groupId, clientId: { not: null } }, orderBy: { active: "desc" } }))?.clientId;
  if (!clientId || !(await db.client.findUnique({ where: { id: clientId } }))) return { error: "Choisissez le client pour qui ce cours est donné." };
  const m = await db.member.create({ data: { firstName, lastName, phone: s(f, "phone", 40), email: s(f, "email", 200)?.toLowerCase(), notes: s(f, "notes", 1000), clientId } });
  await db.enrollment.create({ data: { memberId: m.id, groupId, status: "ACTIF" } });
  revalidatePath(`/gestion/groupes/${groupId}`);
  revalidatePath(`/gestion/clients/${clientId}`);
  return { ok: `${firstName} ajouté(e) au cours.` };
}

/** Annule une séance et prévient les inscrits (notification + e-mail). */
export async function cancelSession(sessionId: string, _: Res, f: FormData): Promise<Res> {
  const me = await requireStaff();
  const se = await db.session.findUniqueOrThrow({ where: { id: sessionId }, include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { include: { user: true } } } } } } } });
  if (me.role !== "ADMIN" && se.group?.intervenantId !== me.id) return { error: "Seul l'intervenant du cours ou le bureau peut annuler." };
  const reason = s(f, "reason", 300) ?? "";
  await db.session.update({ where: { id: sessionId }, data: { status: "ANNULEE", note: reason || "Annulée" } });
  await releaseCancelledSessions([sessionId]);
  const a = await getAsso();
  const label = `${se.group?.name ?? "Séance"} du ${date(se.start)} à ${time(se.start)}`;
  await notify(se.group?.enrollments.map((e) => e.member.user?.id) ?? [], { type: "EVENT", title: `Séance annulée : ${label}`, body: reason, link: "/espace" }, me.id);
  if (bool(f, "mail")) await sendMails((se.group?.enrollments ?? []).filter((e) => e.member.email).map((e) => ({ to: e.member.email!, subject: `Annulation : ${label}`, text: `Bonjour ${e.member.firstName},\n\nLa séance ${label} est annulée.${reason ? `\n${reason}` : ""}\n\nÀ bientôt,\n${a.name}` })));
  if (se.groupId) {
    const ch = await db.channel.findUnique({ where: { groupId: se.groupId } });
    if (ch) await db.message.create({ data: { channelId: ch.id, userId: me.id, body: `❌ Séance annulée : ${label}${reason ? ` — ${reason}` : ""}` } });
  }
  revalidatePath("/gestion/planning");
  return { ok: "Séance annulée, inscrits prévenus." };
}

export async function restoreSession(sessionId: string) {
  await requireSessionManager(sessionId);
  await db.session.update({ where: { id: sessionId }, data: { status: "PREVUE", note: null } });
  revalidatePath("/gestion/planning");
}

export async function setReplacement(sessionId: string, _: Res, f: FormData): Promise<Res> {
  const me = await requireSessionManager(sessionId);
  const before = await db.session.findUniqueOrThrow({ where: { id: sessionId }, include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { select: { user: { select: { id: true } } } } } } } } } });
  const replacement = s(f, "replacement", 120);
  await db.session.update({ where: { id: sessionId }, data: { replacement, note: s(f, "note", 300) } });
  // les inscrits sont prévenus du changement d'intervenant (notification dans leur espace)
  if (replacement && replacement !== before.replacement && before.group && before.start > new Date())
    await notify(before.group.enrollments.map((e) => e.member.user?.id), { type: "EVENT", title: `${before.group.name} du ${date(before.start)} : cours assuré par ${replacement}`, body: s(f, "note", 300) ?? undefined, link: "/espace" }, me?.id);
  revalidatePath("/gestion/planning");
  return { ok: replacement ? "Remplacement enregistré, inscrits prévenus." : "Enregistré." };
}

/** Séance ponctuelle (stage, atelier, cours de rattrapage). */
export async function addSession(_: Res, f: FormData): Promise<Res> {
  // séance rattachée à un cours : bureau ou intervenant du cours ; séance « hors cours » : bureau seulement
  if (s(f, "groupId")) await requireGroupManager(s(f, "groupId")); else await requireAdmin();
  const day = s(f, "day"), st = s(f, "start"), en = s(f, "end");
  if (!dayOk(day) || !hmOk(st) || !hmOk(en)) return { error: "Date et horaires requis." };
  await db.session.create({ data: { groupId: s(f, "groupId"), start: fromParis(day!, st!), end: fromParis(day!, en!), note: s(f, "note", 300), facilityId: s(f, "facilityId") } });
  revalidatePath("/gestion/planning");
  return { ok: "Séance ajoutée." };
}

/** Pointage depuis le navigateur (en ligne) — la version hors ligne passe par /api/pointage. */
export async function markAttendance(sessionId: string, memberId: string, present: boolean) {
  const me = await requireSessionManager(sessionId);
  if (!(await canMark(sessionId, memberId))) return;
  await db.attendance.upsert({ where: { sessionId_memberId: { sessionId, memberId } }, update: { present, markedBy: me.name, markedAt: new Date() }, create: { sessionId, memberId, present, markedBy: me.name } });
  await applyCard(sessionId, memberId);
}

