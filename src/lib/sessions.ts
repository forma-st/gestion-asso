import { db } from "./db";
import { fromParis, parisParts } from "./format";

const dayKey = (d: Date) => parisParts(d).key;
const addDays = (key: string, n: number) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isoWeekday = (key: string) => { const w = new Date(`${key}T12:00:00Z`).getUTCDay(); return w === 0 ? 7 : w; };

/**
 * Crée les séances d'un cours sur la saison (chaque semaine au jour et à l'heure du créneau),
 * hors fermetures (vacances, salle indisponible). Idempotent : ne recrée pas une séance existante.
 */
export async function generateSessions(groupId: string, fromDate = new Date()) {
  const g = await db.group.findUnique({ where: { id: groupId }, include: { season: { include: { closures: true } } } });
  if (!g || !g.active) return 0;
  const startKey = dayKey(g.season.start > fromDate ? g.season.start : fromDate);
  const endKey = dayKey(g.season.end);
  let k = startKey;
  while (isoWeekday(k) !== g.weekday) k = addDays(k, 1);
  const existing = await db.session.findMany({ where: { groupId, start: { gte: fromParis(startKey) } }, select: { start: true } });
  const have = new Set(existing.map((e) => dayKey(e.start)));
  const data: { groupId: string; start: Date; end: Date; facilityId: string | null }[] = [];
  for (; k <= endKey; k = addDays(k, 7)) {
    if (have.has(k)) continue;
    const start = fromParis(k, g.startTime);
    if (g.season.closures.some((c) => start >= c.start && start <= c.end)) continue;
    data.push({ groupId, start, end: fromParis(k, g.endTime), facilityId: g.facilityId });
  }
  if (data.length) await db.session.createMany({ data });
  return data.length;
}

/** Applique une fermeture : annule les séances concernées (sans supprimer les présences déjà pointées). */
export async function applyClosure(seasonId: string, start: Date, end: Date) {
  const where = { group: { seasonId }, start: { gte: start, lte: end }, attendances: { none: {} } };
  const ids = (await db.session.findMany({ where, select: { id: true } })).map((x) => x.id);
  const r = await db.session.updateMany({ where: { id: { in: ids } }, data: { status: "ANNULEE", note: "Fermeture" } });
  const { releaseCancelledSessions } = await import("./gifts");
  await releaseCancelledSessions(ids);
  return r;
}

/** Prochaine séance prévue d'un cours. */
export function nextSession(groupId: string) {
  return db.session.findFirst({ where: { groupId, status: "PREVUE", end: { gte: new Date() } }, orderBy: { start: "asc" } });
}

/** Adhérents attendus à une séance (inscrits actifs ou à l'essai). */
export async function rosterOf(sessionId: string) {
  const s = await db.session.findUnique({ where: { id: sessionId }, include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: true } } } }, event: { include: { registrations: true } }, rsvps: true, attendances: true } });
  if (!s) return null;
  const members = (s.group?.enrollments ?? []).map((e) => e.member).sort((a, b) => a.lastName.localeCompare(b.lastName));
  return { session: s, members };
}
