import { currentUser } from "@/lib/auth";
import { renderDoc } from "@/lib/officialDocs";
import { pdfResponse } from "@/lib/pdf";

/** Document officiel généré à la volée (paramètres en query : date, lieu, ordre du jour…). Bureau uniquement. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const q = Object.fromEntries(new URL(req.url).searchParams);
  try {
    const { pdf, title } = await renderDoc(id, q);
    return pdfResponse(pdf, `${title.replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 80)}.pdf`);
  } catch { return new Response("Document inconnu", { status: 404 }); }
}
