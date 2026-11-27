import type { Invoice } from "@prisma/client";

type L = { label: string; quantity: number; unitPrice: number };
const iso = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export function InvoiceFields({ inv, kind }: { inv?: Invoice | null; kind?: string }) {
  const lines: L[] = inv ? JSON.parse(inv.lines) : [];
  const rows = Array.from({ length: Math.max(4, lines.length + 2) }, (_, i) => lines[i] ?? null);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Type</span><select name="kind" defaultValue={inv?.kind ?? kind ?? "FACTURE"} className="input"><option value="DEVIS">Devis</option><option value="FACTURE">Facture</option><option value="AVOIR">Avoir</option></select></label>
        <label className="sm:col-span-2"><span className="label">Objet</span><input name="label" defaultValue={inv?.label ?? ""} placeholder="Séances de yoga au centre social, cycle d'automne" className="input" /></label>
        <label><span className="label">Client</span><input name="clientName" defaultValue={inv?.clientName ?? ""} placeholder="Mairie de…, CE, école, entreprise" className="input" /></label>
        <label><span className="label">E-mail du client</span><input name="clientEmail" type="email" defaultValue={inv?.clientEmail ?? ""} className="input" /></label>
        <label><span className="label">Échéance / validité</span><input name="dueDate" type="date" defaultValue={iso(inv?.dueDate)} className="input" /></label>
        <label className="sm:col-span-3"><span className="label">Adresse du client (et SIRET s&apos;il s&apos;agit d&apos;un professionnel)</span><textarea name="clientAddress" rows={2} defaultValue={inv?.clientAddress ?? ""} className="input" /></label>
      </div>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th>Désignation</th><th className="w-20">Qté</th><th className="w-28">Prix unit. (€)</th></tr></thead>
        <tbody>{rows.map((l, i) => <tr key={i}><td className="pr-2 pb-1"><input name={`l${i}`} defaultValue={l?.label ?? ""} className="input py-1.5" /></td><td className="pr-2 pb-1"><input name={`q${i}`} defaultValue={l?.quantity ?? ""} inputMode="decimal" className="input py-1.5" /></td><td className="pb-1"><input name={`p${i}`} defaultValue={l?.unitPrice ?? ""} inputMode="decimal" className="input py-1.5" /></td></tr>)}</tbody></table>
      <label className="block"><span className="label">Conditions / notes (apparaissent sur le document)</span><textarea name="notes" rows={2} defaultValue={inv?.notes ?? ""} className="input" /></label>
    </div>
  );
}
