import { db } from "./db";

/** Une personne ne peut être pointée que si elle est inscrite au cours, invitée avec un bon cadeau,
 *  ou adhérente de la saison (rattrapage dans un autre cours) — jamais une fiche quelconque. */
export async function canMark(sessionId: string, memberId: string) {
  const s = await db.session.findUnique({ where: { id: sessionId }, select: { groupId: true, group: { select: { seasonId: true } } } });
  if (!s) return false;
  const [e, gb, ms] = await Promise.all([
    s.groupId ? db.enrollment.findFirst({ where: { groupId: s.groupId, memberId }, select: { id: true } }) : null,
    db.giftBooking.findFirst({ where: { sessionId, card: { memberId } }, select: { id: true } }),
    s.group ? db.membership.findFirst({ where: { memberId, seasonId: s.group.seasonId, status: { not: "ANNULEE" } }, select: { id: true } }) : null,
  ]);
  return !!(e || gb || ms);
}
