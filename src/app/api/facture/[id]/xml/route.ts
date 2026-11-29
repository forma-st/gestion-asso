import { currentUser } from "@/lib/auth";
import { invoiceXml } from "@/lib/invoices";

/** Facture électronique structurée seule (UN/CEFACT CII, profil EN 16931) : dépôt sur une plateforme agréée ou Chorus Pro. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  try {
    const { inv, xml } = await invoiceXml(id);
    if (!inv.number) return new Response("Émettez d'abord la facture.", { status: 400 });
    return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${inv.number}.xml"` } });
  } catch { return new Response("Introuvable", { status: 404 }); }
}
