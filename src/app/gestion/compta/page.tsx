import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { date, eur, fromParis } from "@/lib/format";
import { CATEGORIES, categoryLabel } from "@/lib/ledger";
import { balances, incomeStatement } from "@/lib/accounting";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addEntry, budgetFromPrevious, deleteEntry, importBank, saveBudget, saveOpening, setCategory, toggleReconciled } from "./actions";
import { getAsso } from "@/lib/association";
import Link from "next/link";

export const metadata = { title: "Comptabilité" };

export default async function Compta({ searchParams }: { searchParams: Promise<{ p?: string; c?: string; a?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const seasons = await db.season.findMany({ orderBy: { start: "desc" } });
  const cur = await currentSeason();
  const y = new Date().getFullYear();
  const periods = [...seasons.map((x) => ({ id: x.id, label: `Saison ${x.label}`, from: x.start, to: x.end })), ...[y, y - 1].map((yy) => ({ id: `Y${yy}`, label: `Année civile ${yy}`, from: fromParis(`${yy}-01-01`), to: fromParis(`${yy}-12-31`, "23:59") }))];
  const p = periods.find((x) => x.id === sp.p) ?? periods.find((x) => x.id === cur?.id) ?? periods[periods.length - 2];
  const where = { date: { gte: p.from, lte: p.to }, ...(sp.c ? { category: sp.c } : {}), ...(sp.a ? { account: sp.a } : {}) };
  const season = seasons.find((x) => x.id === p.id);
  const [entries, st, bal, opening, budget, volunteer, a] = await Promise.all([
    db.entry.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 400 }),
    incomeStatement(p.from, p.to), balances(),
    db.setting.findUnique({ where: { key: "compta.opening" } }).then((r) => (r ? JSON.parse(r.value) : {}) as { BANQUE?: number; CAISSE?: number; date?: string }),
    season ? db.budgetLine.findMany({ where: { seasonId: season.id } }) : [],
    db.volunteerHours.aggregate({ where: { date: { gte: p.from, lte: p.to } }, _sum: { hours: true } }),
    getAsso(),
  ]);
  const real = (id: string) => (st.recettes.find((c) => c.id === id)?.amount ?? 0) - (st.depenses.find((c) => c.id === id)?.amount ?? 0);
  const rate = Number(a.volunteerRate) || 0;
  const vh = volunteer._sum.hours ?? 0;
  const toClassify = entries.filter((e) => e.reference?.startsWith("BANK:") && (e.category === "658" || e.category === "758"));
  const unreconciled = entries.filter((e) => e.account === "BANQUE" && !e.reconciled).length;
  const catOptions = [<optgroup key="D" label="Dépenses">{CATEGORIES.filter((c) => c.type === "D").map((c) => <option key={c.id} value={c.id}>{c.label} ({c.id})</option>)}</optgroup>, <optgroup key="R" label="Recettes">{CATEGORIES.filter((c) => c.type === "R").map((c) => <option key={c.id} value={c.id}>{c.label} ({c.id})</option>)}</optgroup>];
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title="Comptabilité" subtitle="Comptabilité de trésorerie (recettes / dépenses) au plan comptable associatif. Les règlements des adhérents s'y inscrivent automatiquement."
        actions={<><form className="flex gap-2"><select name="p" defaultValue={p.id} className="input">{periods.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select><button className="btn-secondary">Voir</button></form><a href={`/api/export/compta?p=${p.id}`} className="btn-secondary">Export Excel</a><a href={`/api/export/fec?p=${p.id}`} className="btn-secondary" title="Fichier des écritures comptables (format normé, pour l'expert-comptable)">FEC</a></>} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-slate-500">Solde banque (calculé)</div><div className="text-2xl font-semibold">{eur(bal.BANQUE)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Solde caisse</div><div className="text-2xl font-semibold">{eur(bal.CAISSE)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Recettes / dépenses</div><div className="text-lg font-semibold"><span className="text-emerald-700">{eur(st.totalR)}</span> / <span className="text-rose-600">{eur(st.totalD)}</span></div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Résultat {p.label.toLowerCase()}</div><div className={`text-2xl font-semibold ${st.result < 0 ? "text-rose-600" : "text-emerald-700"}`}>{eur(st.result)}</div></div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Saisir une dépense ou une recette">
          <ActionForm action={addEntry} submit="Enregistrer" reset className="grid gap-2 sm:grid-cols-2">
            <label><span className="label">Date</span><input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
            <label><span className="label">Montant (€)</span><input name="amount" inputMode="decimal" className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Libellé</span><input name="label" placeholder="Facture intervenante octobre, assurance MAIF…" className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Catégorie</span><select name="category" defaultValue="604" className="input">{catOptions}</select></label>
            <label><span className="label">Compte</span><select name="account" className="input"><option value="BANQUE">Banque</option><option value="CAISSE">Caisse (espèces)</option></select></label>
            <label><span className="label">Pièce / n° de chèque</span><input name="reference" className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Justificatif (photo, PDF)</span><input name="receipt" type="file" accept="image/*,application/pdf" capture="environment" className="input" /></label>
          </ActionForm>
        </Card>
        <Card title="Relevé bancaire et rapprochement">
          <p className="mb-2 text-sm text-slate-600">Exportez le relevé depuis votre banque en ligne (CSV, OFX ou XML camt.053) puis importez-le : les virements qui citent un n° de facture la soldent, les remises de prélèvements sont validées, les autres opérations sont rapprochées des écritures ou créées « à classer ». <Link href="/gestion/banque" className="text-link-600">Qonto : synchronisation automatique</Link></p>
          <ActionForm action={importBank} submit="Importer le relevé"><input name="file" type="file" accept=".csv,.ofx,.qfx,.xml,.sta,text/csv,application/xml" className="input" /></ActionForm>
          <p className="mt-2 text-xs text-slate-500">{unreconciled} écriture(s) bancaire(s) non rapprochée(s) sur la période.</p>
          <details className="mt-3"><summary className="cursor-pointer text-xs text-link-600">Soldes d&apos;ouverture</summary><ActionForm action={saveOpening} submit="Enregistrer" small className="mt-2 grid grid-cols-3 items-end gap-2"><input name="BANQUE" defaultValue={opening.BANQUE ?? ""} placeholder="banque" className="input" /><input name="CAISSE" defaultValue={opening.CAISSE ?? ""} placeholder="caisse" className="input" /><input name="date" type="date" defaultValue={opening.date ?? ""} className="input" /></ActionForm></details>
        </Card>
      </div>

      {toClassify.length > 0 && (
        <Card title={`À classer (${toClassify.length})`}>
          <ul className="divide-y divide-slate-100 text-sm">{toClassify.map((e) => <li key={e.id} className="py-2"><ActionForm action={setCategory.bind(null, e.id)} submit="Classer" small className="flex flex-wrap items-center gap-2"><span className="w-24 text-xs text-slate-500">{date(e.date)}</span><input name="label" defaultValue={e.label} className="input flex-1 py-1" /><span className={`w-24 text-right tabular-nums ${e.amount < 0 ? "text-rose-600" : "text-emerald-700"}`}>{eur(e.amount)}</span><select name="category" defaultValue={e.category} className="input max-w-xs py-1">{catOptions}</select></ActionForm></li>)}</ul>
        </Card>
      )}

      <Card title="Compte de résultat">
        <div className="grid gap-6 sm:grid-cols-2 text-sm">
          <div><h3 className="mb-1 font-semibold text-rose-700">Dépenses</h3><ul>{st.depenses.map((c) => <li key={c.id} className="flex justify-between py-0.5"><a href={`?p=${p.id}&c=${c.id}`} className="hover:underline">{c.id} · {c.label}</a><span className="tabular-nums">{eur(c.amount)}</span></li>)}</ul><div className="mt-1 flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{eur(st.totalD)}</span></div></div>
          <div><h3 className="mb-1 font-semibold text-emerald-700">Recettes</h3><ul>{st.recettes.map((c) => <li key={c.id} className="flex justify-between py-0.5"><a href={`?p=${p.id}&c=${c.id}`} className="hover:underline">{c.id} · {c.label}</a><span className="tabular-nums">{eur(c.amount)}</span></li>)}</ul><div className="mt-1 flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{eur(st.totalR)}</span></div></div>
        </div>
      </Card>

      {season && (
        <Card title={`Budget prévisionnel ${season.label} et réalisé`} actions={<form action={budgetFromPrevious.bind(null, season.id)}><button data-confirm="Remplacer le budget par le réalisé de la saison précédente ?" className="text-sm text-link-600 hover:underline">Reprendre le réalisé de la saison précédente</button></form>}>
          <ActionForm action={saveBudget.bind(null, season.id)} submit="Enregistrer le budget" small>
            <table className="w-full text-sm"><thead className="text-left text-xs text-slate-500"><tr><th>Compte</th><th className="w-32">Budget (€)</th><th className="w-28 text-right">Réalisé</th><th className="w-20 text-right">%</th></tr></thead><tbody className="divide-y divide-slate-100">
              {CATEGORIES.map((c) => { const b = budget.find((x) => x.category === c.id)?.amount ?? 0; const r = real(c.id); const pct = b ? Math.round((r / b) * 100) : null; return (
                <tr key={c.id}><td className="py-1"><span className={`mr-1 text-xs ${c.type === "R" ? "text-emerald-700" : "text-rose-700"}`}>{c.type === "R" ? "recette" : "dépense"}</span> {c.id} · {c.label}</td><td><input name={`b${c.id}`} defaultValue={b ? Math.abs(b) : ""} inputMode="decimal" className="input py-1" /></td><td className="text-right tabular-nums">{r ? eur(Math.abs(r)) : "—"}</td><td className={`text-right text-xs ${pct != null && c.type === "D" && pct > 100 ? "text-rose-600" : "text-slate-500"}`}>{pct != null ? `${pct} %` : ""}</td></tr>); })}
              <tr className="font-semibold"><td className="py-1">Résultat prévu</td><td>{eur(budget.reduce((x, l) => x + l.amount, 0))}</td><td className="text-right">{eur(st.result)}</td><td></td></tr>
            </tbody></table>
          </ActionForm>
          <p className="mt-2 text-xs text-slate-500">Ce budget sert aussi au dossier de subvention (Cerfa 12156) et au rapport financier de l&apos;AG.</p>
        </Card>
      )}

      <Card title="Contributions volontaires (bénévolat)" actions={<Link href="/gestion/benevolat" className="text-sm text-link-600">Saisir les heures</Link>}>
        <p className="text-sm">{vh.toLocaleString("fr-FR")} heure(s) de bénévolat sur la période{rate ? <> · valorisation <b>{eur(vh * rate)}</b> au taux de {eur(rate)}/h (comptes 864 « personnel bénévole » et 875 « bénévolat », en annexe ou au pied du compte de résultat)</> : <> · indiquez un taux horaire de valorisation dans Réglages pour l&apos;estimer.</>}</p>
      </Card>

      <Card title={`Journal${sp.c ? ` · ${categoryLabel(sp.c)}` : ""} (${entries.length})`} actions={(sp.c || sp.a) && <a href={`?p=${p.id}`} className="text-sm text-link-600">tout afficher</a>}>
        <div className="mb-2 flex gap-2 text-xs"><a href={`?p=${p.id}&a=BANQUE`} className="rounded-full bg-slate-100 px-2 py-0.5">Banque</a><a href={`?p=${p.id}&a=CAISSE`} className="rounded-full bg-slate-100 px-2 py-0.5">Caisse</a></div>
        <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
          {entries.map((e) => (
            <tr key={e.id}><td className="w-24 py-1.5 text-xs text-slate-500">{date(e.date)}</td><td>{e.label}{e.receiptUrl && <a href={e.receiptUrl} target="_blank" className="ml-2 text-xs text-link-600 underline">justificatif</a>}<div className="text-xs text-slate-400">{e.category} · {categoryLabel(e.category)}{e.reference && !e.reference.startsWith("BANK:") ? ` · ${e.reference}` : ""}</div></td>
              <td className="text-xs text-slate-500">{e.account === "CAISSE" ? "caisse" : "banque"}</td>
              <td className={`text-right tabular-nums ${e.amount < 0 ? "text-rose-600" : "text-emerald-700"}`}>{eur(e.amount)}</td>
              <td className="w-16 text-right text-xs">{e.account === "BANQUE" && <form action={toggleReconciled.bind(null, e.id)} className="inline"><button title={e.reconciled ? "Rapprochée avec le relevé (cliquer pour annuler)" : "Non rapprochée (cliquer pour marquer rapprochée)"} aria-label={e.reconciled ? "Rapprochée : annuler" : "Marquer comme rapprochée"} className={`px-1 ${e.reconciled ? "font-semibold text-emerald-700" : "text-slate-500"}`}>{e.reconciled ? "✓" : "○"}</button></form>} {!e.paymentId && <form action={deleteEntry.bind(null, e.id)} className="inline"><button className="px-1 text-slate-500 hover:text-rose-600" aria-label={`Supprimer l'écriture ${e.label}`} data-confirm="Supprimer cette écriture de la comptabilité ?">✕</button></form>}</td></tr>
          ))}
        </tbody></table>
      </Card>
    </div>
  );
}
