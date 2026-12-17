import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { WEEKDAYS } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { GroupFields } from "@/components/GroupFields";
import { saveGroup } from "./actions";

export const metadata = { title: "Cours et groupes" };

export default async function Groups({ searchParams }: { searchParams: Promise<{ s?: string; mine?: string }> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const cur = await currentSeason();
  const seasons = await db.season.findMany({ orderBy: { start: "desc" }, select: { id: true, label: true } });
  const seasonId = sp.s ?? cur?.id;
  const [groups, staff, facilities] = await Promise.all([
    db.group.findMany({ where: { seasonId, apa: false, ...(me.role === "INTERVENANT" || sp.mine ? { intervenantId: me.id } : {}) }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], include: { intervenant: true, facility: true, _count: { select: { enrollments: { where: { status: "ACTIF" } } } }, enrollments: { where: { status: "ATTENTE" }, select: { id: true } }, sessions: { where: { start: { lte: new Date() }, status: "PREVUE" }, select: { _count: { select: { attendances: { where: { present: true } } } } } } } }),
    db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.facility.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const days = [...new Set(groups.map((g) => g.weekday))];
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title={sp.mine ? "Mes cours" : "Cours et groupes"} subtitle="Créneaux hebdomadaires : les séances de la saison sont créées automatiquement (hors vacances)." actions={<form className="flex gap-2"><select name="s" aria-label="Saison" defaultValue={seasonId} className="input">{seasons.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select><button className="btn-secondary">Voir</button></form>} />
      {days.map((d) => (
        <section key={d}>
          <h2 className="mb-2 text-sm font-semibold text-slate-600">{WEEKDAYS[d]}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.filter((g) => g.weekday === d).map((g) => {
              const done = g.sessions.length; const avg = done ? g.sessions.reduce((a, x) => a + x._count.attendances, 0) / done : 0;
              return (
                <Link key={g.id} href={`/gestion/groupes/${g.id}`} className={`card block border-l-4 p-4 transition hover:shadow-md ${g.active ? "" : "opacity-50"}`} style={{ borderLeftColor: g.color }}>
                  <div className="flex items-start justify-between gap-2"><b>{g.name}</b><span className="text-sm tabular-nums text-slate-500">{g.startTime}–{g.endTime}</span></div>
                  <div className="mt-1 text-sm text-slate-500">{[g.activity, g.level, g.facility?.name].filter(Boolean).join(", ")}</div>
                  <div className="mt-1 text-sm text-slate-500">{g.intervenant ? `avec ${g.intervenant.name}` : "intervenant à définir"}</div>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs">
                    <span className={g.capacity && g._count.enrollments >= g.capacity ? "font-semibold text-rose-600" : ""}>{g._count.enrollments}{g.capacity ? ` / ${g.capacity}` : ""} inscrits</span>
                    {g.enrollments.length > 0 && <span className="text-amber-700">{g.enrollments.length} en attente</span>}
                    {done > 0 && <span>{avg.toFixed(1)} présents en moyenne</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      {!groups.length && <p className="text-sm text-slate-500">Aucun cours pour cette saison.</p>}
      {isAdmin(me) && seasons.length > 0 && (
        <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau cours / créneau</summary>
          <div className="border-t border-slate-100 p-5"><ActionForm action={saveGroup.bind(null, null)} submit="Créer le cours et ses séances"><GroupFields seasons={seasons} staff={staff} facilities={facilities} seasonId={seasonId} /></ActionForm></div>
        </details>
      )}
    </div>
  );
}
