import { PAYMENT_METHODS } from "@/lib/format";

/** Bloc « règlement » : moyen, montant, échéances, Pass'Sport. */
export function PayFields({ amount, optional = false }: { amount?: number; optional?: boolean }) {
  return (
    <div className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
      <label><span className="label">Moyen de paiement</span><select name="method" defaultValue={optional ? "" : "CHEQUE"} className="input">{optional && <option value="">— régler plus tard —</option>}{Object.entries(PAYMENT_METHODS).filter(([k]) => !["CB", "HELLOASSO", "PASS_SPORT"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><span className="label">Montant total réglé (€)</span><input name="amount" inputMode="decimal" defaultValue={amount != null ? amount.toFixed(2) : ""} placeholder="reste dû" className="input" /></label>
      <label><span className="label">En combien de fois</span><select name="count" defaultValue="1" className="input">{[1, 2, 3, 4, 9, 10].map((n) => <option key={n} value={n}>{n === 1 ? "1 fois" : `${n} fois${n === 3 ? " (oct., janv., avril)" : n >= 9 ? " (mensuel en prélèvement)" : ""}`}</option>)}</select></label>
      <label><span className="label">N° de chèque / référence</span><input name="reference" className="input" /></label>
      <label><span className="label">1re échéance le</span><input name="firstDue" type="date" className="input" /></label>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="paid" defaultChecked /> 1er règlement reçu aujourd&apos;hui</label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="passSport" /> Pass&apos;Sport (déduit, remboursé via Le Compte Asso) — code :<input name="passSportCode" placeholder="code à 10 caractères" className="input max-w-[12rem] py-1" /></label>
      <p className="text-xs text-slate-500 sm:col-span-3">Plusieurs chèques : l&apos;adhésion est validée dès la remise, chaque chèque est encaissé à sa date (onglet Paiements › remise en banque). Prélèvement SEPA : une échéance par mois, prélevée depuis l&apos;onglet Banque (mandat signé à enregistrer sur la fiche).</p>
    </div>
  );
}
