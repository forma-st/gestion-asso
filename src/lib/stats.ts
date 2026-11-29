import { db } from "./db";
import { ageAt } from "./format";

/** Statistiques d'une saison : effectifs, profils, fréquentation, fidélité (rapport d'activité, dossiers de subvention, mairie). */
export async function seasonStats(seasonId: string) {
  const season = await db.season.findUniqueOrThrow({ where: { id: seasonId } });
  const prev = await db.season.findFirst({ where: { start: { lt: season.start } }, orderBy: { start: "desc" } });
  const ms = await db.membership.findMany({ where: { seasonId, status: { in: ["VALIDEE", "EN_ATTENTE"] } }, include: { member: true } });
  const members = ms.map((m) => m.member);
  const prevIds = prev ? new Set((await db.membership.findMany({ where: { seasonId: prev.id, status: "VALIDEE" }, select: { memberId: true } })).map((m) => m.memberId)) : new Set<string>();
  const renewed = members.filter((m) => prevIds.has(m.id)).length;
  const at = season.start;
  const brackets: [string, number, number][] = [["Moins de 18 ans", 0, 17], ["18-25 ans", 18, 25], ["26-40 ans", 26, 40], ["41-60 ans", 41, 60], ["61-75 ans", 61, 75], ["Plus de 75 ans", 76, 200]];
  const ages = brackets.map(([l, a, b]) => ({ label: l, n: members.filter((m) => { const x = ageAt(m.birthDate, at); return x != null && x >= a && x <= b; }).length }));
  const unknownAge = members.filter((m) => !m.birthDate).length;
  const gender = [...[["F", "Femmes"], ["H", "Hommes"]].map(([k, l]) => ({ label: l, n: members.filter((m) => (m.gender ?? "").toUpperCase() === k).length })), { label: "Autre / non renseigné", n: members.filter((m) => !["F", "H"].includes((m.gender ?? "").toUpperCase())).length }];
  const cities = [...members.reduce((acc, m) => acc.set(m.city || "Non renseignée", (acc.get(m.city || "Non renseignée") ?? 0) + 1), new Map<string, number>())].sort((x, y) => y[1] - x[1]);
  const groups = await db.group.findMany({ where: { seasonId }, include: { _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } }, sessions: { where: { start: { lte: new Date() }, status: "PREVUE" }, include: { _count: { select: { attendances: { where: { present: true } } } } } } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] });
  const attendance = groups.map((g) => {
    const pointed = g.sessions.filter((s) => s._count.attendances > 0);
    const avg = pointed.length ? pointed.reduce((x, s) => x + s._count.attendances, 0) / pointed.length : 0;
    return { id: g.id, name: g.name, enrolled: g._count.enrollments, capacity: g.capacity, held: g.sessions.length, pointed: pointed.length, avg, rate: g._count.enrollments ? avg / g._count.enrollments : 0, fill: g.capacity ? g._count.enrollments / g.capacity : null };
  });
  const [hours, events] = await Promise.all([
    db.volunteerHours.aggregate({ where: { date: { gte: season.start, lte: season.end } }, _sum: { hours: true } }),
    db.event.findMany({ where: { start: { gte: season.start, lte: season.end } }, include: { registrations: { select: { seats: true, volunteer: true } } } }),
  ]);
  return {
    season, prev, total: members.length, newcomers: members.length - renewed, renewed, retention: prevIds.size ? renewed / prevIds.size : null,
    ages, unknownAge, gender, cities, attendance, volunteerHours: hours._sum.hours ?? 0,
    events: events.map((e) => ({ title: e.title, participants: e.registrations.filter((r) => !r.volunteer).reduce((x, r) => x + r.seats, 0), volunteers: e.registrations.filter((r) => r.volunteer).length })),
    minors: members.filter((m) => { const x = ageAt(m.birthDate, at); return x != null && x < 18; }).length,
  };
}
