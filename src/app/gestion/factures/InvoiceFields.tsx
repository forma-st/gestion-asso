import type { Invoice } from "@prisma/client";
import { CLIENT_KINDS, NATURES } from "@/lib/invoices";

type L = { label: string; quantity: number; unitPrice: number };
const iso = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** Devis / facture / avoir. Choisir un client du fichier reprend ses coordonnées (SIREN, Chorus Pro…). */
export function InvoiceFields({ inv, kind, clients = [] }: { inv?: Invoice | null; kind?: string; clients?: { id: string; name: string }[] }) {
  const lines: L[] = inv ? JSON.parse(inv.lines) : [];
  const rows = Array.from({ length: Math.max(4, lines.length + 2) }, (_, i) => lines[i] ?? null);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Type</span><select name="kind" defaultValue={inv?.kind ?? kind ?? "FACTURE"} className="input"><option value="DEVIS">Devis</option><option value="FACTURE">Facture</option><option value="AVOIR">Avoir</option></select></label>
        <label className="sm:col-span-2"><span className="label">Objet</span><input name="label" defaultValue={inv?.label ?? ""} placeholder="Séances de yoga au centre social, cycle d'automne" className="input" /></label>
        <label className="sm:col-span-3"><span className="label">Client du fichier (recommandé : coordonnées, SIREN, Chorus Pro repris automatiquement)</span>
          <select name="clientId" defaultValue={inv?.clientId ?? ""} className="input"><option value="">— saisie libre ci-dessous —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>
      <details className="rounded-xl bg-slate-50 p-3" open={!!inv && !inv.clientId}>
        <summary className="cursor-pointer text-sm font-medium">Client hors fichier / compléments</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label><span className="label">Nom du client</span><input name="clientName" defaultValue={inv?.clientId ? "" : inv?.clientName ?? ""} placeholder="Mairie de…, CE, école, entreprise" className="input" /></label>
          <label><span className="label">Type</span><select name="clientKind" defaultValue={inv?.clientId ? "" : inv?.clientKind ?? ""} className="input"><option value="">—</option>{Object.entries(CLIENT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="label">E-mail du client</span><input name="clientEmail" type="email" defaultValue={inv?.clientId ? "" : inv?.clientEmail ?? ""} className="input" /></label>
          <label className="sm:col-span-3"><span className="label">Adresse</span><input name="clientAddress" defaultValue={inv?.clientId ? "" : inv?.clientAddress ?? ""} className="input" /></label>
          <label><span className="label">Code postal</span><input name="clientPostalCode" defaultValue={inv?.clientId ? "" : inv?.clientPostalCode ?? ""} className="input" /></label>
          <label><span className="label">Ville</span><input name="clientCity" defaultValue={inv?.clientId ? "" : inv?.clientCity ?? ""} className="input" /></label>
          <label><span className="label">SIREN (client professionnel)</span><input name="clientSiren" defaultValue={inv?.clientId ? "" : inv?.clientSiren ?? ""} inputMode="numeric" className="input" /></label>
          <label><span className="label">SIRET (collectivité)</span><input name="clientSiret" defaultValue={inv?.clientId ? "" : inv?.clientSiret ?? ""} inputMode="numeric" className="input" /></label>
          <label><span className="label">Code service (Chorus Pro)</span><input name="serviceCode" defaultValue={inv?.clientId ? "" : inv?.serviceCode ?? ""} className="input" /></label>
          <label><span className="label">N° d&apos;engagement / bon de commande</span><input name="engagementNumber" defaultValue={inv?.engagementNumber ?? ""} className="input" /></label>
        </div>
      </details>
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Échéance / validité</span><input name="dueDate" type="date" defaultValue={iso(inv?.dueDate)} className="input" /></label>
        <label><span className="label">Nature de l&apos;opération</span><select name="operationNature" defaultValue={inv?.operationNature ?? "SERVICES"} className="input">{Object.entries(NATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span className="label">Règlement</span><select name="paymentMethod" defaultValue={inv?.paymentMethod ?? "VIREMENT"} className="input"><option value="VIREMENT">Virement</option><option value="CHEQUE">Chèque</option><option value="PRELEVEMENT">Prélèvement SEPA (mandat signé)</option></select></label>
        <label className="sm:col-span-3"><span className="label">Lieu de la prestation (si différent de l&apos;adresse du client)</span><input name="deliveryAddress" defaultValue={inv?.deliveryAddress ?? ""} placeholder="Salle polyvalente, 3 rue des Écoles…" className="input" /></label>
      </div>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th>Désignation</th><th className="w-20">Qté</th><th className="w-28">Prix unit. (€)</th></tr></thead>
        <tbody>{rows.map((l, i) => <tr key={i}><td className="pr-2 pb-1"><input name={`l${i}`} defaultValue={l?.label ?? ""} className="input py-1.5" /></td><td className="pr-2 pb-1"><input name={`q${i}`} defaultValue={l?.quantity ?? ""} inputMode="decimal" className="input py-1.5" /></td><td className="pb-1"><input name={`p${i}`} defaultValue={l?.unitPrice ?? ""} inputMode="decimal" className="input py-1.5" /></td></tr>)}</tbody></table>
      <label className="block"><span className="label">Conditions / notes (apparaissent sur le document)</span><textarea name="notes" rows={2} defaultValue={inv?.notes ?? ""} className="input" /></label>
    </div>
  );
}
