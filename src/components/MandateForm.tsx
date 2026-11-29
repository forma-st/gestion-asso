import { ActionForm } from "./ActionForm";
import { saveMandate } from "@/app/gestion/banque/actions";

/** Saisie d'un mandat de prélèvement SEPA signé (papier ou PDF signé). */
export function MandateForm({ memberId, clientId, defaultName }: { memberId?: string; clientId?: string; defaultName?: string }) {
  return (
    <details><summary className="cursor-pointer text-sm text-link-600">+ Enregistrer un mandat signé</summary>
      <ActionForm action={saveMandate.bind(null, memberId ? { memberId } : { clientId })} submit="Enregistrer le mandat" reset className="mt-2 grid items-end gap-2 sm:grid-cols-4">
        <label className="sm:col-span-2"><span className="label">Titulaire du compte</span><input name="debtorName" defaultValue={defaultName} className="input" /></label>
        <label className="sm:col-span-2"><span className="label">IBAN</span><input name="iban" placeholder="FR76 …" autoComplete="off" className="input font-mono" /></label>
        <label><span className="label">BIC (facultatif)</span><input name="bic" className="input font-mono" /></label>
        <label><span className="label">Signé le</span><input name="signedAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
        <label><span className="label">RUM (vide = automatique)</span><input name="rum" className="input" /></label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="oneOff" /> ponctuel</label>
        <p className="text-xs text-slate-500 sm:col-span-4">Imprimez le <a href={`/api/mandat?${memberId ? `m=${memberId}` : `c=${clientId}`}`} target="_blank" className="text-link-600 underline">formulaire de mandat</a> à faire signer, puis conservez-le (durée du mandat + 13 mois). L&apos;IBAN n&apos;est affiché ensuite que partiellement.</p>
      </ActionForm>
    </details>
  );
}
