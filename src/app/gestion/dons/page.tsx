import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date, eur, fromParis } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { createReceipt } from "./actions";

export const metadata = { title: "Reçus de dons" };

export default async function Donations({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireAdmin();
  const a = await getAsso();
  const y = Number((await searchParams).y) || new Date().getFullYear();
  const list = await db.donationReceipt.findMany({ where: { date: { gte: fromParis(`${y}-01-01`), lte: fromParis(`${y}-12-31`, "23:59") } }, orderBy: { number: "desc" } });
  const total = list.reduce((x, r) => x + r.amount, 0);
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🎁 Reçus de dons" subtitle="Reçus fiscaux Cerfa 11580 (dons, abandons de frais des bénévoles)." actions={<form className="flex gap-2"><select name="y" defaultValue={y} className="input">{[0, 1, 2, 3].map((i) => <option key={i}>{new Date().getFullYear() - i}</option>)}</select><button className="btn-secondary">Voir</button></form>} />
      {!a.taxDeductible && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">⚠️ Seule une association d&apos;intérêt général peut délivrer des reçus fiscaux (activité non lucrative, gestion désintéressée, pas au profit d&apos;un cercle restreint). En cas de doute : demande de rescrit fiscal auprès des impôts. Activez l&apos;option dans Réglages › Association.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-slate-500">Reçus émis en {y}</div><div className="text-2xl font-semibold">{list.length}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Montant total</div><div className="text-2xl font-semibold">{eur(total)}</div></div>
        <div className="card p-4 text-xs text-slate-600">À déclarer chaque année (art. 222 bis CGI) : montant total des dons et nombre de reçus — avec la 2065 pour les associations imposées, sinon en ligne sur l&apos;espace professionnel impots.gouv.fr.</div>
      </div>
      <Card title="+ Nouveau reçu">
        <ActionForm action={createReceipt} submit="Créer le reçu" reset className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Donateur</span><input name="donorName" className="input" /></label>
          <label><span className="label">E-mail</span><input name="email" type="email" className="input" /></label>
          <label><span className="label">Montant (€)</span><input name="amount" inputMode="decimal" className="input" /></label>
          <label className="sm:col-span-2"><span className="label">Adresse complète</span><input name="donorAddress" className="input" /></label>
          <label><span className="label">Date du don</span><input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
          <label><span className="label">Nature</span><select name="nature" className="input"><option value="NUMERAIRE">Numéraire</option><option value="ABANDON_FRAIS">Abandon de frais (bénévole)</option><option value="NATURE">Don en nature</option></select></label>
          <label><span className="label">Mode</span><select name="method" className="input"><option value="VIREMENT">Virement / CB</option><option value="CHEQUE">Chèque</option><option value="ESPECES">Espèces</option></select></label>
          <div className="space-y-1 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="ledger" defaultChecked /> inscrire en comptabilité</label><label className="flex items-center gap-2"><input type="checkbox" name="send" defaultChecked /> envoyer par e-mail</label></div>
        </ActionForm>
      </Card>
      <Card title={`Reçus ${y}`}>
        <ul className="divide-y divide-slate-100 text-sm">{list.map((r) => <li key={r.id} className="flex items-center gap-3 py-2"><code className="text-xs">{r.number}</code><span className="flex-1">{r.donorName}</span><span className="text-xs text-slate-500">{date(r.date)}</span><span className="tabular-nums">{eur(r.amount)}</span><a href={`/api/recu/${r.id}`} target="_blank" className="text-xs text-link-600 hover:underline">PDF</a></li>)}{!list.length && <li className="py-2 text-slate-500">Aucun reçu.</li>}</ul>
      </Card>
    </div>
  );
}
