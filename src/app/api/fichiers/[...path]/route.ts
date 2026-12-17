import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { openStream } from "@/lib/storage";

/** Fichiers stockés en local : réservés aux comptes connectés (les documents publics restent accessibles à tous). */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = `/api/fichiers/${path.map(encodeURIComponent).join("/")}`;
  const raw = `/api/fichiers/${path.join("/")}`;
  const u = await currentUser();
  if (!u) {
    const pub = await db.document.findFirst({ where: { visibility: "PUBLIC", fileUrl: { in: [url, raw] } }, select: { id: true } });
    if (!pub) return new Response("Accès réservé", { status: 401 });
  }
  if (u && /^\/api\/fichiers\/(sante|intervenants)\//.test(raw) && u.role !== "ADMIN") return new Response("Accès réservé", { status: 403 });
  if (u && u.role !== "ADMIN") {
    const doc = await db.document.findFirst({ where: { fileUrl: { in: [url, raw] } }, select: { visibility: true } });
    if (doc && (doc.visibility === "BUREAU" || (doc.visibility === "INTERVENANTS" && u.role === "ADHERENT"))) return new Response("Accès réservé", { status: 403 });
  }
  const s = await openStream(raw);
  if (!s) return new Response("Introuvable", { status: 404 });
  const ext = raw.split(".").pop()?.toLowerCase();
  const type = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "application/octet-stream";
  return new Response(s, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=300" } });
}
