import { currentUser } from "@/lib/auth";
import { receiptPdf } from "@/lib/cerfa";
import { pdfResponse } from "@/lib/pdf";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  return pdfResponse(await receiptPdf(id), `recu-fiscal-${id}.pdf`);
}
