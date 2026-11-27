import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";

/** Droit d'accès / portabilité (RGPD) : toutes les données de l'adhérent en JSON. */
export async function GET() {
  const u = await currentUser();
  if (!u) return new Response("Connexion requise", { status: 401 });
  const member = u.memberId ? await db.member.findUnique({ where: { id: u.memberId }, include: { memberships: { include: { payments: true } }, enrollments: { include: { group: { select: { name: true } } } }, attendances: { select: { present: true, markedAt: true, sessionId: true } }, rsvps: true } }) : null;
  const messages = await db.message.findMany({ where: { userId: u.id }, select: { body: true, createdAt: true, channel: { select: { name: true } } } });
  const body = JSON.stringify({ compte: { email: u.email, nom: u.name, role: u.role, creeLe: u.createdAt }, fiche: member, messages }, null, 2);
  return new Response(body, { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="mes-donnees.json"' } });
}
