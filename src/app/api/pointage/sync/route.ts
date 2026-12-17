import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { consumeBooking, releaseBooking } from "@/lib/gifts";
import { applyCard } from "@/lib/cards";

type Mark = { sessionId: string; memberId: string; present: boolean; at: string };

/**
 * Synchronisation des pointages saisis hors ligne. Idempotent : on peut renvoyer le même lot sans risque.
 * En cas de conflit (deux appareils), le pointage le plus récent l'emporte.
 */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u || u.role === "ADHERENT") return Response.json({ error: "auth" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { marks?: Mark[] } | null;
  const marks = (body?.marks ?? []).slice(0, 2000).filter((m) => typeof m.sessionId === "string" && typeof m.memberId === "string" && typeof m.present === "boolean");
  const sessions = await db.session.findMany({ where: { id: { in: [...new Set(marks.map((m) => m.sessionId))] } }, include: { group: { select: { intervenantId: true, seasonId: true } } } });
  // une seule lecture des pointages déjà connus, au lieu d'une par personne
  const known = new Map((marks.length ? await db.attendance.findMany({ where: { OR: marks.map((m) => ({ sessionId: m.sessionId, memberId: m.memberId })) }, select: { sessionId: true, memberId: true, present: true, markedAt: true } }) : []).map((a) => [`${a.sessionId}:${a.memberId}`, a]));
  // seules les personnes inscrites au cours (ou invitées avec un bon cadeau) peuvent être pointées
  const groupIds = [...new Set(sessions.map((x) => x.groupId).filter((x): x is string => !!x))];
  const seasonIds = [...new Set(sessions.map((x) => x.group?.seasonId).filter((x): x is string => !!x))];
  const [enr, guests, ms] = await Promise.all([
    db.enrollment.findMany({ where: { groupId: { in: groupIds } }, select: { groupId: true, memberId: true } }),
    db.giftBooking.findMany({ where: { sessionId: { in: sessions.map((x) => x.id) } }, select: { sessionId: true, card: { select: { memberId: true } } } }),
    db.membership.findMany({ where: { seasonId: { in: seasonIds }, status: { not: "ANNULEE" }, memberId: { in: [...new Set(marks.map((m) => m.memberId))] } }, select: { seasonId: true, memberId: true } }),
  ]);
  const allowed = new Set([...enr.map((e) => `g:${e.groupId}:${e.memberId}`), ...guests.map((b) => `s:${b.sessionId}:${b.card.memberId}`), ...ms.map((x) => `y:${x.seasonId}:${x.memberId}`)]);
  let saved = 0;
  for (const m of marks) {
    const s = sessions.find((x) => x.id === m.sessionId);
    if (!s || (u.role !== "ADMIN" && s.group?.intervenantId !== u.id)) continue;
    if (!allowed.has(`g:${s.groupId}:${m.memberId}`) && !allowed.has(`s:${s.id}:${m.memberId}`) && !allowed.has(`y:${s.group?.seasonId}:${m.memberId}`)) continue;
    const at = new Date(m.at); const when = isNaN(+at) || at > new Date() ? new Date() : at;
    const ex = known.get(`${m.sessionId}:${m.memberId}`);
    if (ex && ex.markedAt > when) continue;
    if (ex && ex.present === m.present) { saved++; continue; } // renvoi d'un pointage identique : rien à refaire (carte, bon cadeau)
    await db.attendance.upsert({ where: { sessionId_memberId: { sessionId: m.sessionId, memberId: m.memberId } }, update: { present: m.present, markedBy: u.name, markedAt: when }, create: { sessionId: m.sessionId, memberId: m.memberId, present: m.present, markedBy: u.name, markedAt: when } }).catch(() => null);
    await applyCard(m.sessionId, m.memberId); // carte de séances : décompte ou recrédit
    // invité avec un bon cadeau : présent = une séance du bon consommée
    if (m.present) { const gb = await db.giftBooking.findFirst({ where: { sessionId: m.sessionId, status: "CONFIRME", card: { memberId: m.memberId } } }); if (gb) await consumeBooking(gb.id); } else await releaseBooking(m.sessionId, m.memberId);
    saved++;
  }
  return Response.json({ ok: true, saved });
}
