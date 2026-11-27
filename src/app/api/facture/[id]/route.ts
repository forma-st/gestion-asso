import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date } from "@/lib/format";
import { buildPdf, eurPdf, pdfResponse } from "@/lib/pdf";

type L = { label: string; quantity: number; unitPrice: number };
const KIND: Record<string, string> = { DEVIS: "Devis", FACTURE: "Facture", AVOIR: "Avoir" };

/** Devis / facture / avoir avec les mentions obligatoires (art. 242 nonies A annexe II CGI, L441-9 code de commerce). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id } });
  if (!inv) return new Response("Introuvable", { status: 404 });
  const a = await getAsso();
  const lines = JSON.parse(inv.lines) as L[];
  const pdf = await buildPdf([
    { t: "title", text: `${KIND[inv.kind]} ${inv.number ?? "- BROUILLON"}` },
    { t: "kv", rows: [["Date", date(inv.issueDate ?? inv.createdAt)], [inv.kind === "DEVIS" ? "Valable jusqu'au" : "Échéance", inv.dueDate ? date(inv.dueDate) : "à réception"], ["Client", `${inv.clientName}${inv.clientAddress ? `\n${inv.clientAddress}` : ""}`], ["Objet", inv.label]] },
    { t: "table", head: ["Désignation", "Qté", "P.U.", "Total"], widths: [285, 50, 80, 80], right: [1, 2, 3], rows: [...lines.map((l) => [l.label, String(l.quantity).replace(".", ","), eurPdf(l.unitPrice), eurPdf(l.quantity * l.unitPrice)]), ["Total net à payer", "", "", eurPdf(inv.total)]] },
    { t: "p", text: a.vatMention || "TVA non applicable, article 261-7-1° b du CGI", bold: true, size: 9 },
    ...(inv.notes ? [{ t: "p" as const, text: inv.notes, size: 9 }] : []),
    ...(inv.kind === "FACTURE" ? [{ t: "p" as const, text: `Règlement par virement${a.iban ? ` - IBAN ${a.iban}${a.bic ? ` - BIC ${a.bic}` : ""}` : ""} ou par chèque à l'ordre de ${a.name}. Pas d'escompte pour paiement anticipé. En cas de retard (clients professionnels) : pénalités au taux de 3 fois le taux d'intérêt légal et indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 du code de commerce).`, size: 8, color: [0.4, 0.4, 0.45] as [number, number, number] }] : []),
    ...(inv.kind === "DEVIS" ? [{ t: "p" as const, text: "Bon pour accord - date et signature du client :", size: 9 }, { t: "space" as const, h: 50 }] : []),
  ], { footer: `${a.name} - association loi 1901${a.rna ? ` - RNA ${a.rna}` : ""}${a.siret ? ` - SIRET ${a.siret}` : ""} - ${[a.address, a.postalCode, a.city].filter(Boolean).join(" ")}` });
  return pdfResponse(pdf, `${inv.number ?? "brouillon"}.pdf`);
}
