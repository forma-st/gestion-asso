import type { BillingContract } from "@prisma/client";
import { MODES } from "@/lib/billing";
import { CATEGORIES } from "@/lib/ledger";

const iso = (d?: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d) : "");

export function ContractFields({ c, clients, members, groups, payer }: { c?: BillingContract | null; clients: { id: string; name: string }[]; members: { id: string; name: string }[]; groups: { id: string; name: string }[]; payer?: string }) {
  const cur = c ? (c.clientId ? `C:${c.clientId}` : `M:${c.memberId}`) : payer ?? "";
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="sm:col-span-2"><span className="label">Libellé *</span><input name="label" defaultValue={c?.label ?? ""} placeholder="Yoga au centre social, le mardi" className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Facturé à *</span><select name="payer" defaultValue={cur} className="input"><option value="">—</option><optgroup label="Clients">{clients.map((x) => <option key={x.id} value={`C:${x.id}`}>{x.name}</option>)}</optgroup><optgroup label="Adhérents (cours payés au mois)">{members.map((x) => <option key={x.id} value={`M:${x.id}`}>{x.name}</option>)}</optgroup></select></label>
      <label className="sm:col-span-2"><span className="label">Cours concerné</span><select name="groupId" defaultValue={c?.groupId ?? ""} className="input"><option value="">— aucun (forfait) —</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label><span className="label">Calcul</span><select name="mode" defaultValue={c?.mode ?? "SEANCE"} className="input">{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><span className="label">Prix unitaire / forfait (€) *</span><input name="unitPrice" inputMode="decimal" defaultValue={c?.unitPrice ?? ""} className="input" /></label>
      <label><span className="label">Début *</span><input name="startDate" type="date" defaultValue={iso(c?.startDate) || new Date().toISOString().slice(0, 10)} className="input" /></label>
      <label><span className="label">Fin (facultatif)</span><input name="endDate" type="date" defaultValue={iso(c?.endDate)} className="input" /></label>
      <label><span className="label">Facture établie le … du mois</span><input name="billingDay" type="number" min={1} max={28} defaultValue={c?.billingDay ?? 1} className="input" /></label>
      <label><span className="label">Délai de paiement (jours)</span><input name="paymentTermsDays" type="number" min={0} defaultValue={c?.paymentTermsDays ?? 30} className="input" /></label>
      <label><span className="label">Règlement</span><select name="paymentMethod" defaultValue={c?.paymentMethod ?? "VIREMENT"} className="input"><option value="VIREMENT">Virement</option><option value="PRELEVEMENT">Prélèvement SEPA</option><option value="CHEQUE">Chèque</option></select></label>
      <label><span className="label">Compte de recette</span><select name="category" defaultValue={c?.category ?? "706"} className="input">{CATEGORIES.filter((x) => x.type === "R").map((x) => <option key={x.id} value={x.id}>{x.id} · {x.label}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="autoIssue" defaultChecked={c?.autoIssue ?? true} /> Émettre automatiquement (sinon brouillon à valider)</label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="autoSend" defaultChecked={c?.autoSend ?? false} /> Envoyer par e-mail dès l&apos;émission</label>
      <label className="sm:col-span-4"><span className="label">Mention sur chaque facture</span><textarea name="notes" rows={2} defaultValue={c?.notes ?? ""} placeholder="Convention du 1er septembre 2026" className="input" /></label>
    </div>
  );
}
