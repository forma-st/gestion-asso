import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { batchXml } from "@/lib/bank";

/** Fichier SEPA d'une remise (pain.008 prélèvements / pain.001 virements) à téléverser dans la banque en ligne. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const b = await db.bankBatch.findUnique({ where: { id } });
  if (!b) return new Response("Introuvable", { status: 404 });
  return new Response(await batchXml(id), { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${b.msgId}.xml"` } });
}
