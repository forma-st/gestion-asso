import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date, eur } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { InvoiceFields } from "./InvoiceFields";
import { saveInvoice } from "./actions";

export const metadata = { title: "Devis et factures" };
const ST: Record<string, [string, string]> = { BROUILLON: ["Brouillon", "bg-slate-100 text-slate-600"], EMISE: ["Émis", "bg-sky-100 text-sky-800"], PAYEE: ["Payée", "bg-emerald-100 text-emerald-700"], ACCEPTE: ["Accepté", "bg-emerald-100 text-emerald-700"], REFUSE: ["Refusé", "bg-rose-100 text-rose-700"], ANNULEE: ["Annulée", "bg-slate-100 text-slate-500"] };

export default async function Invoices() {
  await requireAdmin();
  const list = await db.invoice.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  const unpaid = list.filter((i) => i.kind === "FACTURE" && i.status === "EMISE");
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🧾 Devis et factures" subtitle="Pour les prestations de l'association (cours en entreprise, centre social, école, location de matériel…). Les adhésions n'ont pas besoin de facture : elles ont leur attestation." />
      {unpaid.length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">{unpaid.length} facture(s) en attente de règlement : {eur(unpaid.reduce((a, i) => a + i.total, 0))}</p>}
      <div className="card overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">N°</th><th className="px-4 py-2">Client / objet</th><th className="px-4 py-2">Date</th><th className="px-4 py-2 text-right">Montant</th><th className="px-4 py-2">Statut</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{list.map((i) => <tr key={i.id} className="hover:bg-slate-50"><td className="px-4 py-2"><Link href={`/gestion/factures/${i.id}`} className="font-medium text-link-600 hover:underline">{i.number ?? `${i.kind.toLowerCase()} (brouillon)`}</Link></td><td className="px-4 py-2">{i.clientName}<div className="text-xs text-slate-500">{i.label}</div></td><td className="px-4 py-2 text-xs">{date(i.issueDate ?? i.createdAt)}</td><td className="px-4 py-2 text-right tabular-nums">{eur(i.total)}</td><td className="px-4 py-2"><Badge className={ST[i.status][1]}>{ST[i.status][0]}</Badge></td></tr>)}
          {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Aucun document.</td></tr>}</tbody></table></div>
      <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau devis ou facture</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveInvoice.bind(null, null)} submit="Créer le brouillon"><InvoiceFields /></ActionForm></div></details>
    </div>
  );
}
