import { currentUser } from "@/lib/auth";
import { pdfResponse } from "@/lib/pdf";
import { FORUM_DOCS, forumPdf, type ForumDoc } from "@/lib/forum";

/** Documents du forum des associations (bureau et intervenants). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; doc: string }> }) {
  const u = await currentUser();
  if (!u || u.role === "ADHERENT") return new Response("Accès refusé", { status: 403 });
  const { id, doc } = await params;
  if (!(doc in FORUM_DOCS)) return new Response("Introuvable", { status: 404 });
  const r = await forumPdf(id, doc as ForumDoc);
  return r ? pdfResponse(r.bytes, r.name) : new Response("Introuvable", { status: 404 });
}
