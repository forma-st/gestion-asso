import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { currentSeason } from "@/lib/association";

/** Données de pointage (séances de -7 à +7 jours, avec la liste des inscrits) : mises en cache sur le téléphone. */
export async function GET() {
  const u = await currentUser();
  if (!u || u.role === "ADHERENT") return Response.json({ error: "auth" }, { status: 401 });
  const season = await currentSeason();
  const sessions = await db.session.findMany({
    where: { start: { gte: new Date(Date.now() - 7 * 864e5), lte: new Date(Date.now() + 7 * 864e5) }, status: "PREVUE", groupId: { not: null }, ...(u.role === "INTERVENANT" ? { group: { intervenantId: u.id } } : {}) },
    orderBy: { start: "asc" },
    include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { select: { id: true, firstName: true, lastName: true, healthDocAt: true, phone: true, emergencyPhone: true } } } } } }, attendances: true, rsvps: true },
  });
  const others = await db.member.findMany({ where: { archived: false, memberships: { some: { seasonId: season?.id, status: { not: "ANNULEE" } } } }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } });
  return Response.json({
    at: new Date().toISOString(),
    user: u.name,
    sessions: sessions.map((s) => ({
      id: s.id, start: s.start, end: s.end, group: s.group!.name, color: s.group!.color, note: s.note,
      members: s.group!.enrollments.map((e) => ({ id: e.member.id, name: `${e.member.firstName} ${e.member.lastName}`, trial: e.status === "ESSAI", noHealth: !e.member.healthDocAt, phone: e.member.emergencyPhone ?? e.member.phone })).sort((a, b) => a.name.localeCompare(b.name)),
      marks: Object.fromEntries(s.attendances.map((a) => [a.memberId, a.present])),
      rsvp: Object.fromEntries(s.rsvps.map((r) => [r.memberId, r.answer])),
    })),
    others: others.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}` })),
  }, { headers: { "Cache-Control": "no-store" } });
}
