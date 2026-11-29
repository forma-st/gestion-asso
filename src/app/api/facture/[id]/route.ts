import { currentUser } from "@/lib/auth";
import { invoicePdf } from "@/lib/invoices";
import { pdfResponse } from "@/lib/pdf";

/** Devis / facture / avoir en PDF (mentions obligatoires ; XML Factur-X intégré une fois émis). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  try {
    const { pdf, inv } = await invoicePdf(id);
    return pdfResponse(pdf, `${inv.number ?? "brouillon"}.pdf`);
  } catch { return new Response("Introuvable", { status: 404 }); }
}
