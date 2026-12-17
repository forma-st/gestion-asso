import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { openSensitive } from "@/lib/storage";

/**
 * Documents personnels sensibles, servis uniquement après contrôle des droits :
 * - sante/<memberId> : document de santé d'un adhérent — le bureau, l'adhérent lui-même, ou l'intervenant d'un de ses cours ;
 * - justificatif/<credentialId> : justificatif d'un intervenant — le bureau ou l'intervenant concerné.
 */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const u = await currentUser();
  if (!u) return new Response("Accès réservé", { status: 401 });
  let url: string | null = null;
  if (kind === "sante") {
    const m = await db.member.findUnique({ where: { id }, select: { healthDocUrl: true } });
    const ok = u.role === "ADMIN" || u.memberId === id
      || (u.role === "INTERVENANT" && !!(await db.enrollment.findFirst({ where: { memberId: id, group: { intervenantId: u.id } }, select: { id: true } })));
    if (ok) url = m?.healthDocUrl ?? null;
  } else if (kind === "justificatif") {
    const c = await db.credential.findUnique({ where: { id }, select: { userId: true, fileUrl: true } });
    if (c && (u.role === "ADMIN" || c.userId === u.id)) url = c.fileUrl;
  }
  if (!url) return new Response("Introuvable ou accès refusé", { status: 404 });
  const f = await openSensitive(url);
  if (!f) return new Response("Introuvable", { status: 404 });
  return new Response(f.stream, { headers: { "Content-Type": f.type, "Cache-Control": "private, no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });
}
