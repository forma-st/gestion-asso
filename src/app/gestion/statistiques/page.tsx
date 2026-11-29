import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { seasonStats } from "@/lib/stats";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Statistiques" };
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)} %`);

function Bars({ rows, total }: { rows: { label: string; n: number }[]; total: number }) {
  return <ul className="space-y-1.5 text-sm">{rows.map((r) => <li key={r.label}><div className="flex justify-between"><span>{r.label}</span><span className="tabular-nums text-slate-500">{r.n} · {total ? Math.round((r.n / total) * 100) : 0} %</span></div><div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-[var(--brand,#3f6f5e)]" style={{ width: `${total ? (r.n / total) * 100 : 0}%` }} /></div></li>)}</ul>;
}

export default async function Stats({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const seasons = await db.season.findMany({ orderBy: { start: "desc" } });
  const cur = seasons.find((x) => x.id === sp.s) ?? (await currentSeason());
  if (!cur) return <PageHeader title="📊 Statistiques" subtitle="Créez d'abord une saison." />;
  const st = await seasonStats(cur.id);
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title="📊 Statistiques" subtitle="Les chiffres demandés par la mairie, le département, l'ANS et la fédération : effectifs, profils, communes, fréquentation, fidélité."
        actions={<><form className="flex gap-2"><select name="s" defaultValue={cur.id} className="input">{seasons.map((x) => <option key={x.id} value={x.id}>Saison {x.label}</option>)}</select><button className="btn-secondary">Voir</button></form><a href={`/api/export/stats?s=${cur.id}`} className="btn-secondary">⬇️ Export (Excel)</a></>} />
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="card p-4"><div className="text-xs text-slate-500">Adhérents</div><div className="text-2xl font-semibold">{st.total}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Nouveaux</div><div className="text-2xl font-semibold">{st.newcomers}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Réinscrits{st.prev ? ` (${st.prev.label})` : ""}</div><div className="text-2xl font-semibold">{st.renewed}</div><div className="text-xs text-slate-500">fidélité {pct(st.retention)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Mineurs</div><div className="text-2xl font-semibold">{st.minors}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Heures de bénévolat</div><div className="text-2xl font-semibold">{st.volunteerHours.toLocaleString("fr-FR")}</div></div>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Âges (au début de saison)"><Bars rows={st.ages} total={st.total} />{st.unknownAge > 0 && <p className="mt-2 text-xs text-slate-500">{st.unknownAge} date(s) de naissance non renseignée(s).</p>}</Card>
        <Card title="Femmes / hommes"><Bars rows={st.gender} total={st.total} /></Card>
        <Card title="Communes de résidence"><Bars rows={st.cities.slice(0, 8).map(([label, n]) => ({ label, n }))} total={st.total} />{st.cities.length > 8 && <p className="mt-2 text-xs text-slate-500">+ {st.cities.length - 8} autre(s) commune(s)</p>}</Card>
      </div>
      <Card title="Fréquentation des cours">
        <table className="w-full text-sm"><thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Cours</th><th className="text-right">Inscrits</th><th className="text-right">Remplissage</th><th className="text-right">Séances tenues</th><th className="text-right">Présents en moyenne</th><th className="text-right">Assiduité</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{st.attendance.map((g) => <tr key={g.id}><td className="py-1.5">{g.name}</td><td className="text-right">{g.enrolled}{g.capacity ? ` / ${g.capacity}` : ""}</td><td className="text-right">{pct(g.fill)}</td><td className="text-right">{g.held}<span className="text-xs text-slate-400"> ({g.pointed} pointées)</span></td><td className="text-right">{g.avg.toFixed(1).replace(".", ",")}</td><td className={`text-right ${g.rate && g.rate < 0.5 ? "text-amber-700" : ""}`}>{pct(g.rate)}</td></tr>)}</tbody></table>
      </Card>
      {st.events.length > 0 && <Card title="Événements"><ul className="text-sm">{st.events.map((e) => <li key={e.title} className="flex justify-between py-0.5"><span>{e.title}</span><span className="text-slate-500">{e.participants} participant(s) · {e.volunteers} bénévole(s)</span></li>)}</ul></Card>}
    </div>
  );
}
