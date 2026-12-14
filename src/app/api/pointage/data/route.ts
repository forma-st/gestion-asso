import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { cardBalances } from "@/lib/cards";

/** Données de pointage (séances de -7 à +7 jours, avec la liste des inscrits) : mises en cache sur le téléphone. */
export async function GET() {
  const u = await currentUser();
  if (!u || u.role === "ADHERENT") return Response.json({ error: "auth" }, { status: 401 });
  const season = await currentSeason();
  const sessions = await db.session.findMany({
    where: { start: { gte: new Date(Date.now() - 7 * 864e5), lte: new Date(Date.now() + 7 * 864e5) }, status: "PREVUE", groupId: { not: null }, group: { apa: false, ...(u.role === "INTERVENANT" ? { intervenantId: u.id } : {}) } }, // sport santé : pointage dans sa propre feuille
    orderBy: { start: "asc" },
    include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { select: { id: true, firstName: true, lastName: true, healthDocAt: true, phone: true, emergencyPhone: true, clientId: true } } } } } }, attendances: true, rsvps: true },
  });
  // participant d'un cours facturé à un client : le certificat relève de la structure cliente
  const others = await db.member.findMany({ where: { archived: false, memberships: { some: { seasonId: season?.id, status: { not: "ANNULEE" } } } }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } });
  // invités venus avec un bon cadeau : ajoutés à la liste de leur séance
  const bookings = await db.giftBooking.findMany({ where: { sessionId: { in: sessions.map((s) => s.id) }, status: { in: ["CONFIRME", "FAIT"] }, card: { memberId: { not: null } } }, include: { card: { select: { memberId: true } } } });
  const guestMembers = await db.member.findMany({ where: { id: { in: bookings.map((b) => b.card.memberId!) } }, select: { id: true, firstName: true, lastName: true, phone: true } });
  const guests = bookings.map((b) => ({ ...b, member: guestMembers.find((m) => m.id === b.card.memberId) })).filter((b) => b.member);
  // cartes de séances : solde affiché pour les personnes qui ne suivent pas ce cours à l'année
  const ids = [...new Set([...sessions.flatMap((s) => s.group!.enrollments.map((e) => e.member.id)), ...others.map((m) => m.id), ...guestMembers.map((m) => m.id)])];
  const balances = await cardBalances(ids, season?.id);
  const ms = season ? await db.membership.findMany({ where: { seasonId: season.id, memberId: { in: Object.keys(balances) }, status: { not: "ANNULEE" } }, select: { memberId: true, lines: true } }) : [];
  const yearlyFormulas = new Set((await db.formula.findMany({ where: { kind: "COTISATION", seasonId: season?.id }, select: { id: true } })).map((f) => f.id));
  const yearly = new Set(ms.filter((m) => { try { return (JSON.parse(m.lines) as { formulaId: string | null }[]).some((l) => l.formulaId && yearlyFormulas.has(l.formulaId)); } catch { return false; } }).map((m) => m.memberId));
  const card = (id: string, enrolledActive: boolean) => (balances[id] && !(yearly.has(id) && enrolledActive) ? balances[id].left : null);
  return Response.json({
    at: new Date().toISOString(),
    user: u.name,
    sessions: sessions.map((s) => ({
      id: s.id, start: s.start, end: s.end, group: s.group!.name, color: s.group!.color, note: s.note,
      members: [
        ...s.group!.enrollments.map((e) => ({ id: e.member.id, name: `${e.member.firstName} ${e.member.lastName}`, trial: e.status === "ESSAI", noHealth: !e.member.healthDocAt && !e.member.clientId, phone: e.member.emergencyPhone ?? e.member.phone, gift: false, card: card(e.member.id, e.status === "ACTIF") })),
        ...guests.filter((g) => g.sessionId === s.id && !s.group!.enrollments.some((e) => e.member.id === g.member!.id)).map((g) => ({ id: g.member!.id, name: `${g.member!.firstName} ${g.member!.lastName}`, trial: false, noHealth: false, phone: g.phone ?? g.member!.phone, gift: true })),
      ].sort((a, b) => a.name.localeCompare(b.name)),
      marks: Object.fromEntries(s.attendances.map((a) => [a.memberId, a.present])),
      rsvp: Object.fromEntries(s.rsvps.map((r) => [r.memberId, r.answer])),
    })),
    others: others.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}`, card: card(m.id, false) })),
  }, { headers: { "Cache-Control": "no-store" } });
}
