import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date, eur } from "@/lib/format";
import { getAsso } from "@/lib/association";
import { lucrativeRevenue } from "@/lib/invoices";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { InvoiceFields } from "./InvoiceFields";
import { saveInvoice } from "./actions";

export const metadata = { title: "Devis et factures" };
const ST: Record<string, [string, string]> = { BROUILLON: ["Brouillon", "bg-slate-100 text-slate-600"], EMISE: ["Émis", "bg-sky-100 text-sky-800"], PAYEE: ["Payée", "bg-emerald-100 text-emerald-700"], ACCEPTE: ["Accepté", "bg-emerald-100 text-emerald-700"], REFUSE: ["Refusé", "bg-rose-100 text-rose-700"], ANNULEE: ["Annulée", "bg-slate-100 text-slate-500"] };
const TR: Record<string, string> = { EMAIL: "✉️", CHORUS: "🏛️ Chorus", PA: "⚡ PA" };

export default async function Invoices({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireAdmin();
  const { f } = await searchParams;
  const where = f === "impayees" ? { kind: "FACTURE", status: "EMISE" } : f === "brouillons" ? { status: "BROUILLON" } : f === "mensuelles" ? { contractId: { not: null } } : {};
  const [list, clients, lr, a, unpaidAll] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { createdAt: "desc" }, take: 300 }),
    db.client.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    lucrativeRevenue(), getAsso(),
    db.invoice.findMany({ where: { kind: "FACTURE", status: "EMISE" }, select: { total: true, dueDate: true } }),
  ]);
  const late = unpaidAll.filter((i) => i.dueDate && i.dueDate < new Date());
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🧾 Devis et factures" subtitle="Prestations de l'association (cours en entreprise, centre social, école, mairie, cours payés au mois…). Les adhésions n'ont pas besoin de facture : elles ont leur attestation."
        actions={<><Link href="/gestion/facturation" className="btn-secondary">🔁 Facturation mensuelle</Link><Link href="/gestion/clients" className="btn-secondary">🏢 Clients</Link></>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-slate-500">À encaisser</div><div className="text-xl font-semibold">{eur(unpaidAll.reduce((x, i) => x + i.total, 0))}</div><div className="text-xs text-slate-500">{unpaidAll.length} facture(s){late.length ? <span className="text-rose-600"> · {late.length} en retard</span> : ""}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Recettes lucratives {new Date().getFullYear()} ({lr.categories.join(", ")})</div><div className={`text-xl font-semibold ${lr.ratio >= 1 ? "text-rose-600" : lr.ratio >= 0.8 ? "text-amber-700" : ""}`}>{eur(lr.amount)}</div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className={`h-1.5 rounded-full ${lr.ratio >= 0.8 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, lr.ratio * 100)}%` }} /></div><div className="text-xs text-slate-500">seuil de franchise : {eur(lr.threshold)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Facture électronique</div><div className="text-sm font-medium">{a.vatRegime === "NON_ASSUJETTI" ? "Association non assujettie : pas d'obligation" : "Assujettie : réception obligatoire depuis le 1/09/2026"}</div><div className="text-xs text-slate-500">Chaque facture émise contient son XML Factur-X (EN 16931). <Link href="/gestion/reglages#r-asso" className="text-link-600">Réglages</Link></div></div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">{[["", "Toutes"], ["impayees", "À encaisser"], ["brouillons", "Brouillons"], ["mensuelles", "Mensuelles"]].map(([k, l]) => <Link key={k} href={k ? `?f=${k}` : "?"} className={`rounded-full px-3 py-1 ${(f ?? "") === k ? "bg-slate-800 text-[#fff]" : "bg-slate-100"}`}>{l}</Link>)}</div>
      <div className="card overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">N°</th><th className="px-4 py-2">Client / objet</th><th className="px-4 py-2">Date</th><th className="px-4 py-2 text-right">Montant</th><th className="px-4 py-2">Statut</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{list.map((i) => <tr key={i.id} className="hover:bg-slate-50"><td className="px-4 py-2"><Link href={`/gestion/factures/${i.id}`} className="font-medium text-link-600 hover:underline">{i.number ?? `${i.kind.toLowerCase()} (brouillon)`}</Link>{i.contractId && <span title="Facturation mensuelle" className="ml-1">🔁</span>}</td><td className="px-4 py-2">{i.clientName}<div className="text-xs text-slate-500">{i.label}</div></td><td className="px-4 py-2 text-xs">{date(i.issueDate ?? i.createdAt)}</td><td className="px-4 py-2 text-right tabular-nums">{eur(i.total)}</td><td className="px-4 py-2"><Badge className={ST[i.status][1]}>{ST[i.status][0]}</Badge>{i.status === "EMISE" && i.kind === "FACTURE" && i.dueDate && i.dueDate < new Date() && <Badge className="ml-1 bg-rose-100 text-rose-700">en retard</Badge>}{TR[i.transmission] && <span className="ml-1 text-xs text-slate-500">{TR[i.transmission]}</span>}</td></tr>)}
          {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Aucun document.</td></tr>}</tbody></table></div>
      <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau devis ou facture</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveInvoice.bind(null, null)} submit="Créer le brouillon"><InvoiceFields clients={clients} /></ActionForm></div></details>
    </div>
  );
}
