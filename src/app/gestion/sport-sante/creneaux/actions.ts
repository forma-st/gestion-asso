"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { num, s } from "@/lib/forms";
import { type Log, logAccess, requireSante, sdb, seal } from "@/lib/sante";

export type Res = { error?: string; ok?: string } | null;
const ids = (v: string) => v.split(",").filter(Boolean);

/** Inscrit des personnes suivies à un créneau (l'inscription reste dans la base santé). */
export async function enroll(groupId: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const chosen = f.getAll("bid").map(String);
  if (!chosen.length) return { error: "Choisissez au moins une personne." };
  const rows = await sdb.beneficiary.findMany({ where: { id: { in: chosen } }, select: { id: true, groupIds: true } });
  for (const b of rows) {
    if (ids(b.groupIds).includes(groupId)) continue;
    await sdb.beneficiary.update({ where: { id: b.id }, data: { groupIds: [...ids(b.groupIds), groupId].join(",") } });
    await logAccess(u.id, b.id, "inscription à un créneau");
  }
  revalidatePath(`/gestion/sport-sante/creneaux/${groupId}`);
  return { ok: `${rows.length} personne(s) inscrite(s).` };
}

export async function unenroll(groupId: string, bid: string) {
  const u = await requireSante();
  const b = await sdb.beneficiary.findUniqueOrThrow({ where: { id: bid }, select: { groupIds: true } });
  await sdb.beneficiary.update({ where: { id: bid }, data: { groupIds: ids(b.groupIds).filter((g) => g !== groupId).join(",") } });
  await logAccess(u.id, bid, "sortie d'un créneau");
  revalidatePath(`/gestion/sport-sante/creneaux/${groupId}`);
}

/** Feuille de séance : présence, effort perçu, douleur, tolérance et remarque de chaque personne. */
export async function saveSheet(sessionId: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const se = await db.session.findUnique({ where: { id: sessionId }, select: { start: true, group: { select: { apa: true } } } });
  if (!se?.group?.apa) return { error: "Séance introuvable." };
  const people = f.getAll("ids").map(String);
  const existing = await sdb.sessionLog.findMany({ where: { sessionId, beneficiaryId: { in: people } }, select: { id: true, beneficiaryId: true } });
  let n = 0;
  for (const id of people) {
    const pres = s(f, `${id}_present`);
    if (!pres) continue;
    const log: Log = { borg: num(f, `${id}_borg`) ?? undefined, pain: num(f, `${id}_pain`) ?? undefined, tolerance: s(f, `${id}_tolerance`, 20) ?? undefined, incident: s(f, `${id}_incident`, 1000) ?? undefined };
    const data = { present: pres === "oui", enc: seal(log) };
    const old = existing.find((x) => x.beneficiaryId === id);
    if (old) await sdb.sessionLog.update({ where: { id: old.id }, data });
    else await sdb.sessionLog.create({ data: { ...data, beneficiaryId: id, sessionId, date: se.start } });
    n++;
  }
  await logAccess(u.id, null, `pointage de séance ${sessionId}`);
  revalidatePath(`/gestion/sport-sante/seance/${sessionId}`);
  return n ? { ok: `Séance enregistrée (${n} personne${n > 1 ? "s" : ""}).` } : { error: "Indiquez au moins une présence ou une absence." };
}
