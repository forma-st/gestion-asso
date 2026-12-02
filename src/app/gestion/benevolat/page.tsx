import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { date, eur } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addHours, deleteHours } from "./actions";

export const metadata = { title: "Bénévolat" };
const ACT: Record<string, string> = { GOUVERNANCE: "Bureau, CA, AG", ANIMATION: "Animation de cours, accueil", EVENEMENT: "Événements (Téléthon, stages…)", ADMINISTRATIF: "Secrétariat, comptabilité, dossiers", AUTRE: "Autre" };

export default async function Volunteering() {
  await requireAdmin();
  const [season, a] = await Promise.all([currentSeason(), getAsso()]);
  const from = season?.start ?? new Date(Date.now() - 365 * 864e5), to = season?.end ?? new Date();
  const [rows, members, events, staff] = await Promise.all([
    db.volunteerHours.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: "desc" }, include: { event: { select: { title: true } } } }),
    db.member.findMany({ where: { archived: false }, orderBy: { lastName: "asc" }, select: { id: true, firstName: true, lastName: true } }),
    db.event.findMany({ where: { start: { gte: from } }, orderBy: { start: "desc" }, select: { id: true, title: true } }),
    db.user.findMany({ where: { role: "ADMIN", active: true }, select: { name: true } }),
  ]);
  const rate = Number(a.volunteerRate) || 0;
  const total = rows.reduce((x, r) => x + r.hours, 0);
  const byAct = Object.keys(ACT).map((k) => ({ k, h: rows.filter((r) => r.activity === k).reduce((x, r) => x + r.hours, 0) })).filter((x) => x.h);
  const byPerson = [...rows.reduce((m, r) => m.set(r.name, (m.get(r.name) ?? 0) + r.hours), new Map<string, number>())].sort((x, y) => y[1] - x[1]);
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Bénévolat" subtitle={`Heures données à l'association${season ? ` (saison ${season.label})` : ""} : à valoriser dans les comptes (contributions volontaires, comptes 86/87), le rapport d'activité de l'AG et les dossiers de subvention.`} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-slate-500">Heures</div><div className="text-2xl font-semibold">{total.toLocaleString("fr-FR")}</div><div className="text-xs text-slate-500">{byPerson.length} bénévole(s) · ≈ {(total / 1607).toFixed(2).replace(".", ",")} ETP</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Valorisation</div><div className="text-2xl font-semibold">{rate ? eur(total * rate) : "—"}</div><div className="text-xs text-slate-500">{rate ? `au taux de ${eur(rate)}/h` : "taux horaire à régler dans Réglages"}</div></div>
        <div className="card p-4 text-sm">{byAct.map((x) => <div key={x.k} className="flex justify-between"><span>{ACT[x.k]}</span><b>{x.h} h</b></div>)}{!byAct.length && <span className="text-slate-500">Aucune heure saisie.</span>}</div>
      </div>
      <Card title="+ Saisir des heures">
        <ActionForm action={addHours} submit="Enregistrer" reset className="grid items-end gap-2 sm:grid-cols-6">
          <label className="sm:col-span-2"><span className="label">Adhérent(e)</span><select name="memberId" className="input"><option value="">—</option>{members.map((m) => <option key={m.id} value={m.id}>{m.lastName} {m.firstName}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="label">Ou nom (non adhérent)</span><input name="name" list="vol-names" className="input" /></label><datalist id="vol-names">{staff.map((u) => <option key={u.name} value={u.name} />)}</datalist>
          <label><span className="label">Date</span><input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
          <label><span className="label">Heures</span><input name="hours" inputMode="decimal" className="input" /></label>
          <label className="sm:col-span-2"><span className="label">Activité</span><select name="activity" className="input">{Object.entries(ACT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="label">Événement (facultatif)</span><select name="eventId" className="input"><option value="">—</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="label">Détail</span><input name="notes" className="input" /></label>
        </ActionForm>
      </Card>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Par bénévole" className="lg:col-span-1"><ul className="text-sm">{byPerson.map(([n, h]) => <li key={n} className="flex justify-between py-0.5"><span>{n}</span><b>{h} h</b></li>)}</ul></Card>
        <Card title="Détail" className="lg:col-span-2"><ul className="divide-y divide-slate-100 text-sm">{rows.map((r) => <li key={r.id} className="flex items-center gap-3 py-1.5"><span className="w-24 text-xs text-slate-500">{date(r.date)}</span><span className="flex-1">{r.name} · <span className="text-xs text-slate-500">{ACT[r.activity]}{r.event ? ` · ${r.event.title}` : ""}{r.notes ? ` · ${r.notes}` : ""}</span></span><b>{r.hours} h</b><form action={deleteHours.bind(null, r.id)}><button data-confirm="Supprimer ces heures de bénévolat ?" className="text-xs text-slate-500 hover:text-rose-600">✕</button></form></li>)}</ul></Card>
      </div>
    </div>
  );
}
