import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { WEEKDAYS, longDate, time } from "@/lib/format";
import { sdb } from "@/lib/sante";
import { Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { GroupFields } from "@/components/GroupFields";
import { saveGroup } from "../../groupes/actions";

export const metadata = { title: "Créneaux sport santé" };

export default async function Creneaux() {
  const me = await requireStaff();
  const admin = isAdmin(me);
  const season = await currentSeason();
  const now = new Date(), from = new Date(now.getTime() - 7 * 864e5), to = new Date(now.getTime() + 7 * 864e5);
  const [groups, seasons, staff, facilities] = await Promise.all([
    db.group.findMany({ where: { apa: true, seasonId: season?.id, ...(admin ? {} : { intervenantId: me.id }) }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
      include: { intervenant: { select: { name: true } }, facility: { select: { name: true } }, sessions: { where: { start: { gte: from, lt: to } }, orderBy: { start: "asc" }, select: { id: true, start: true, status: true } } } }),
    db.season.findMany({ orderBy: { start: "desc" }, select: { id: true, label: true } }),
    admin ? db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    admin ? db.facility.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  // effectifs et séances déjà pointées : lus dans la base santé, seulement pour qui y a accès
  const sids = groups.flatMap((g) => g.sessions.map((x) => x.id));
  const [people, pointed] = me.santeAccess ? await Promise.all([
    sdb.beneficiary.findMany({ where: { status: { in: ["BILAN", "EN_COURS"] }, groupIds: { not: "" } }, select: { groupIds: true } }),
    sdb.sessionLog.groupBy({ by: ["sessionId"], where: { sessionId: { in: sids } }, _count: true }),
  ]) : [[], []];
  const count = (gid: string) => people.filter((p) => p.groupIds.split(",").includes(gid)).length;
  const done = new Set(pointed.map((p) => p.sessionId));
  const sessions = groups.flatMap((g) => g.sessions.map((x) => ({ ...x, g }))).sort((a, b) => +a.start - +b.start);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Créneaux et pointage" subtitle="Créneaux d'activité physique adaptée : les séances de la saison sont créées automatiquement (hors vacances), le pointage reste dans la base santé." />

      <Card title="Séances de la semaine" actions={<span className="text-xs text-slate-500">7 jours avant, 7 jours après</span>}>
        {sessions.length ? (
          <ul className="divide-y divide-slate-100">
            {sessions.map((x) => { const past = x.start < now; return (
              <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: x.g.color }} aria-hidden />
                <span className="min-w-[12rem] flex-1"><b className="first-letter:uppercase">{longDate(x.start)}</b> à {time(x.start)}<span className="block text-slate-500">{x.g.name}</span></span>
                {x.status === "ANNULEE" ? <span className="text-rose-700">annulée</span>
                  : me.santeAccess ? <Link href={`/gestion/sport-sante/seance/${x.id}`} className={done.has(x.id) ? "btn-secondary min-h-11 text-sm sm:min-h-9" : past ? "btn-primary min-h-11 text-sm sm:min-h-9" : "btn-secondary min-h-11 text-sm sm:min-h-9"}>{done.has(x.id) ? "Pointage fait, revoir" : past ? "Pointer" : "Préparer la feuille"}</Link> : null}
              </li>); })}
          </ul>
        ) : <Empty>Aucune séance cette semaine.</Empty>}
      </Card>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-600">Créneaux de la saison {season?.label}</h2>
        {groups.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((g) => (
              <Link key={g.id} href={`/gestion/sport-sante/creneaux/${g.id}`} className={`card block border-l-4 p-4 transition hover:shadow-md ${g.active ? "" : "opacity-50"}`} style={{ borderLeftColor: g.color }}>
                <b>{g.name}</b>
                <div className="mt-1 text-sm text-slate-600">{WEEKDAYS[g.weekday]} {g.startTime}–{g.endTime}{g.facility ? `, ${g.facility.name}` : ""}</div>
                <div className="text-sm text-slate-500">{g.intervenant ? `avec ${g.intervenant.name}` : "encadrant à définir"}</div>
                {me.santeAccess && <div className="mt-3 text-xs">{count(g.id)}{g.capacity ? ` / ${g.capacity}` : ""} personne(s) inscrite(s)</div>}
              </Link>
            ))}
          </div>
        ) : <Empty>Aucun créneau sport santé pour l&apos;instant.</Empty>}
      </section>

      {admin && (
        <details className="rounded-xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold">Créer un créneau</summary>
          <p className="mt-2 text-sm text-slate-600">Un créneau n&apos;apparaît sur le site public que si vous cochez la case « Afficher sur le site ». Les personnes inscrites et le pointage restent dans la base santé.</p>
          <ActionForm action={saveGroup.bind(null, null)} submit="Créer le créneau et ses séances" className="mt-4"><GroupFields apa seasons={seasons} staff={staff} facilities={facilities} seasonId={season?.id} /></ActionForm>
        </details>
      )}
    </div>
  );
}
