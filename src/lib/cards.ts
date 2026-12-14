import { db } from "./db";

/**
 * Cartes de séances (formule « Carte de séances » d'une adhésion).
 * Une présence pointée décompte une séance, sauf si la personne suit ce cours à l'année
 * (cotisation de cours + inscription active au cours). Une présence retirée recrédite la carte.
 */
type Line = { formulaId: string | null };
const lineIds = (s: string): string[] => { try { const v = JSON.parse(s) as Line[]; return Array.isArray(v) ? v.map((l) => l.formulaId).filter((x): x is string => !!x) : []; } catch { return []; } };

/** Crée les cartes correspondant aux lignes « carte » d'une adhésion (une carte par ligne) ; annulée, ses cartes le sont aussi. */
export async function syncCards(membershipId: string) {
  const m = await db.membership.findUnique({ where: { id: membershipId }, include: { cards: true } });
  if (!m) return;
  if (m.status === "ANNULEE") { await db.sessionCard.updateMany({ where: { membershipId, status: "ACTIVE" }, data: { status: "ANNULEE" } }); return; }
  const ids = lineIds(m.lines);
  const formulas = await db.formula.findMany({ where: { id: { in: ids }, kind: "CARTE" } });
  for (const f of formulas) {
    const wanted = ids.filter((x) => x === f.id).length;
    const have = m.cards.filter((c) => c.formulaId === f.id && c.status === "ACTIVE").length;
    for (let i = have; i < wanted; i++) await db.sessionCard.create({ data: { memberId: m.memberId, membershipId, formulaId: f.id, seasonId: m.seasonId, label: f.label, total: Math.max(1, f.sessions) } });
  }
}

/** La personne suit-elle ce cours à l'année (pas de décompte) ? */
async function coveredYearly(memberId: string, groupId: string, seasonId: string) {
  const [ms, enr] = await Promise.all([
    db.membership.findFirst({ where: { memberId, seasonId, status: { not: "ANNULEE" } }, select: { lines: true } }),
    db.enrollment.findUnique({ where: { memberId_groupId: { memberId, groupId } }, select: { status: true } }),
  ]);
  if (!ms || enr?.status !== "ACTIF") return false;
  return (await db.formula.count({ where: { id: { in: lineIds(ms.lines) }, kind: "COTISATION" } })) > 0;
}

/** À appeler après chaque pointage : décompte ou recrédite la carte. Idempotent. */
export async function applyCard(sessionId: string, memberId: string) {
  const att = await db.attendance.findUnique({ where: { sessionId_memberId: { sessionId, memberId } } });
  if (!att) return;
  if (!att.present) {
    if (att.cardId) {
      await db.sessionCard.updateMany({ where: { id: att.cardId, used: { gt: 0 } }, data: { used: { decrement: 1 } } });
      await db.attendance.update({ where: { id: att.id }, data: { cardId: null } });
    }
    return;
  }
  if (att.cardId) return;
  const se = await db.session.findUnique({ where: { id: sessionId }, select: { groupId: true, group: { select: { seasonId: true, apa: true } } } });
  if (!se?.groupId || !se.group || se.group.apa) return; // stages, événements et sport santé : pas de carte
  if (await coveredYearly(memberId, se.groupId, se.group.seasonId)) return;
  const ms = await db.membership.findFirst({ where: { memberId, seasonId: se.group.seasonId, status: { not: "ANNULEE" } }, select: { id: true } });
  if (ms) await syncCards(ms.id); // adhésion créée sans passer par le calcul habituel (préinscription…)
  const cards = await db.sessionCard.findMany({ where: { memberId, seasonId: se.group.seasonId, status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
  for (const c of cards.filter((x) => x.used < x.total)) {
    const r = await db.sessionCard.updateMany({ where: { id: c.id, used: { lt: c.total } }, data: { used: { increment: 1 } } });
    if (r.count) { await db.attendance.update({ where: { id: att.id }, data: { cardId: c.id } }); return; }
  }
}

/** Solde des cartes actives de chaque personne pour une saison : { memberId: { left, total } }. */
export async function cardBalances(memberIds: string[], seasonId?: string | null) {
  if (!memberIds.length) return {} as Record<string, { left: number; total: number }>;
  const cards = await db.sessionCard.findMany({ where: { memberId: { in: memberIds }, status: "ACTIVE", ...(seasonId ? { seasonId } : {}) }, select: { memberId: true, total: true, used: true } });
  const out: Record<string, { left: number; total: number }> = {};
  for (const c of cards) { const o = (out[c.memberId] ??= { left: 0, total: 0 }); o.left += c.total - c.used; o.total += c.total; }
  return out;
}
