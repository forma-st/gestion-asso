import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date, eur, PAYMENT_METHODS } from "@/lib/format";
import { Back, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { InvoiceFields } from "../InvoiceFields";
import { creditNote, deleteDraft, issueInvoice, markInvoicePaid, quoteToInvoice, saveInvoice, setQuoteStatus } from "../actions";

export const metadata = { title: "Document" };
const KIND: Record<string, string> = { DEVIS: "Devis", FACTURE: "Facture", AVOIR: "Avoir" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id } });
  if (!inv) notFound();
  const draft = inv.status === "BROUILLON";
  return (
    <div className="max-w-4xl space-y-5">
      <Back href="/gestion/factures">Devis et factures</Back>
      <PageHeader title={`${KIND[inv.kind]} ${inv.number ?? "(brouillon)"}`} subtitle={`${inv.clientName} · ${eur(inv.total)}${inv.issueDate ? ` · émis le ${date(inv.issueDate)}` : ""}${inv.paidAt ? ` · payé le ${date(inv.paidAt)}` : ""}`}
        actions={<a href={`/api/facture/${inv.id}`} target="_blank" className="btn-secondary">📄 PDF</a>} />
      <div className="flex flex-wrap gap-2">
        {draft && <form action={issueInvoice.bind(null, inv.id)}><button className="btn-primary">Émettre (numéro définitif)</button></form>}
        {inv.kind === "DEVIS" && inv.status === "EMISE" && <><form action={setQuoteStatus.bind(null, inv.id, "ACCEPTE")}><button className="btn-secondary">✓ Accepté</button></form><form action={setQuoteStatus.bind(null, inv.id, "REFUSE")}><button className="btn-secondary">✕ Refusé</button></form></>}
        {inv.kind === "DEVIS" && inv.status !== "BROUILLON" && <form action={quoteToInvoice.bind(null, inv.id)}><button className="btn-secondary">→ Créer la facture</button></form>}
        {inv.kind === "FACTURE" && ["EMISE", "PAYEE"].includes(inv.status) && <form action={creditNote.bind(null, inv.id)}><button className="btn-secondary">Annuler par un avoir</button></form>}
        {draft && <form action={deleteDraft.bind(null, inv.id)}><button className="text-sm text-rose-600 hover:underline">Supprimer le brouillon</button></form>}
      </div>
      {inv.kind === "FACTURE" && inv.status === "EMISE" && (
        <Card title="💶 Enregistrer le règlement"><ActionForm action={markInvoicePaid.bind(null, inv.id)} submit="Facture payée" className="grid items-end gap-2 sm:grid-cols-4"><input name="paidAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /><select name="method" className="input">{["VIREMENT", "CHEQUE", "ESPECES", "CB"].map((k) => <option key={k} value={k}>{PAYMENT_METHODS[k]}</option>)}</select><select name="category" className="input"><option value="706">706 Prestations</option><option value="707">707 Ventes</option><option value="74">74 Subvention</option><option value="758">758 Autres</option></select></ActionForm></Card>
      )}
      {draft ? <Card><ActionForm action={saveInvoice.bind(null, inv.id)} submit="Enregistrer"><InvoiceFields inv={inv} /></ActionForm></Card> : <iframe src={`/api/facture/${inv.id}`} className="h-[80vh] w-full rounded-2xl ring-1 ring-slate-200" title="Aperçu" />}
    </div>
  );
}
