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
  const sessions = await db.session.findMany({ where: { id: { in: [...new Set(marks.map((m) => m.sessionId))] } }, include: { group: { select: { intervenantId: true } } } });
  let saved = 0;
  for (const m of marks) {
    const s = sessions.find((x) => x.id === m.sessionId);
    if (!s || (u.role !== "ADMIN" && s.group?.intervenantId !== u.id)) continue;
    const at = new Date(m.at); const when = isNaN(+at) || at > new Date() ? new Date() : at;
    const ex = await db.attendance.findUnique({ where: { sessionId_memberId: { sessionId: m.sessionId, memberId: m.memberId } } });
    if (ex && ex.markedAt > when) continue;
    await db.attendance.upsert({ where: { sessionId_memberId: { sessionId: m.sessionId, memberId: m.memberId } }, update: { present: m.present, markedBy: u.name, markedAt: when }, create: { sessionId: m.sessionId, memberId: m.memberId, present: m.present, markedBy: u.name, markedAt: when } }).catch(() => null);
    await applyCard(m.sessionId, m.memberId); // carte de séances : décompte ou recrédit
    // invité avec un bon cadeau : présent = une séance du bon consommée
    if (m.present) { const gb = await db.giftBooking.findFirst({ where: { sessionId: m.sessionId, status: "CONFIRME", card: { memberId: m.memberId } } }); if (gb) await consumeBooking(gb.id); } else await releaseBooking(m.sessionId, m.memberId);
    saved++;
  }
  return Response.json({ ok: true, saved });
}
