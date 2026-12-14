import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { WEEKDAYS, longDate, time } from "@/lib/format";
import { type Person, STATUSES, logAccess, sdb, unseal } from "@/lib/sante";
import { Back, Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { GroupFields } from "@/components/GroupFields";
import { regenerate, saveGroup, toggleGroup } from "../../../groupes/actions";
import { enroll, unenroll } from "../actions";

export const metadata = { title: "Créneau sport santé" };

export default async function Creneau({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireStaff();
  const admin = isAdmin(me);
  const g = await db.group.findUnique({ where: { id }, include: { intervenant: { select: { name: true } }, facility: { select: { name: true } }, sessions: { orderBy: { start: "asc" }, select: { id: true, start: true, status: true, note: true } } } });
  if (!g?.apa || (!admin && g.intervenantId !== me.id)) notFound();
  const now = new Date();
  const past = g.sessions.filter((x) => x.start < now).reverse(), next = g.sessions.filter((x) => x.start >= now);
  const [seasons, staff, facilities] = admin ? await Promise.all([
    db.season.findMany({ orderBy: { start: "desc" }, select: { id: true, label: true } }),
    db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.facility.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]) : [[], [], []];

  let people: { id: string; status: string; p: Person; mine: boolean }[] = [];
  let pointed = new Map<string, number>();
  if (me.santeAccess) {
    await logAccess(me.id, null, `créneau ${g.name}`);
    const [rows, logs] = await Promise.all([
      sdb.beneficiary.findMany({ where: { status: { in: ["CONTACT", "BILAN", "EN_COURS"] } }, select: { id: true, status: true, enc: true, groupIds: true } }),
      sdb.sessionLog.groupBy({ by: ["sessionId"], where: { sessionId: { in: past.map((x) => x.id) }, present: true }, _count: true }),
    ]);
    people = rows.map((b) => ({ id: b.id, status: b.status, p: unseal<Person>(b.enc), mine: b.groupIds.split(",").includes(id) })).sort((a, b) => a.p.lastName.localeCompare(b.p.lastName));
    pointed = new Map(logs.map((l) => [l.sessionId!, l._count]));
  }
  const inGroup = people.filter((x) => x.mine), others = people.filter((x) => !x.mine);

  return (
    <div className="max-w-6xl space-y-6">
      <Back href="/gestion/sport-sante/creneaux">Créneaux</Back>
      <PageHeader title={g.name} subtitle={`${WEEKDAYS[g.weekday]} ${g.startTime}–${g.endTime}${g.facility ? `, ${g.facility.name}` : ""}${g.intervenant ? `, avec ${g.intervenant.name}` : ""}`} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {me.santeAccess ? (
            <Card title={`Personnes inscrites (${inGroup.length}${g.capacity ? ` / ${g.capacity}` : ""})`}>
              {inGroup.length ? (
                <ul className="divide-y divide-slate-100">
                  {inGroup.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                      <Link href={`/gestion/sport-sante/${x.id}`} className="min-w-[10rem] flex-1 font-medium text-link-600 hover:underline">{x.p.lastName.toUpperCase()} {x.p.firstName}</Link>
                      <Badge className={STATUSES[x.status]?.color ?? ""}>{STATUSES[x.status]?.label ?? x.status}</Badge>
                      <form action={unenroll.bind(null, id, x.id)}><button className="min-h-11 text-xs text-slate-500 hover:underline sm:min-h-0" data-confirm={`Retirer ${x.p.firstName} ${x.p.lastName} de ce créneau ?`}>Retirer</button></form>
                    </li>
                  ))}
                </ul>
              ) : <Empty>Personne n&apos;est encore inscrit à ce créneau.</Empty>}
              {others.length > 0 && (
                <ActionForm action={enroll.bind(null, id)} submit="Inscrire" small reset className="mt-4 border-t border-slate-100 pt-4">
                  <span className="label">Inscrire des personnes suivies</span>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {others.map((x) => <label key={x.id} className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8"><input type="checkbox" name="bid" value={x.id} /> {x.p.lastName.toUpperCase()} {x.p.firstName}</label>)}
                  </div>
                </ActionForm>
              )}
            </Card>
          ) : <Card><p className="text-sm text-slate-600">Les inscriptions et le pointage sont réservés aux encadrants qui ont accès aux dossiers sport santé.</p></Card>}

          <Card title="Séances passées">
            {past.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {past.slice(0, 30).map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="flex-1 first-letter:uppercase">{longDate(x.start)} à {time(x.start)}</span>
                    {x.status === "ANNULEE" ? <span className="text-rose-700">annulée</span> : me.santeAccess && (pointed.has(x.id)
                      ? <Link href={`/gestion/sport-sante/seance/${x.id}`} className="text-link-600 hover:underline">{pointed.get(x.id)} présent(s)</Link>
                      : <Link href={`/gestion/sport-sante/seance/${x.id}`} className="btn-primary min-h-11 text-sm sm:min-h-9">Pointer</Link>)}
                  </li>
                ))}
              </ul>
            ) : <Empty>Aucune séance passée.</Empty>}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card title="Prochaines séances" actions={admin && <form action={regenerate.bind(null, g.id)}><button className="text-sm text-link-600 hover:underline">Compléter la saison</button></form>}>
            {next.length ? (
              <ul className="space-y-1 text-sm">
                {next.slice(0, 8).map((x) => (
                  <li key={x.id} className="flex justify-between gap-2">
                    <span className={`first-letter:uppercase ${x.status === "ANNULEE" ? "text-slate-400 line-through" : ""}`}>{longDate(x.start)}</span>
                    {me.santeAccess && x.status !== "ANNULEE" && <Link href={`/gestion/sport-sante/seance/${x.id}`} className="text-link-600 hover:underline">Feuille</Link>}
                  </li>
                ))}
              </ul>
            ) : <Empty>Aucune séance prévue.</Empty>}
            <p className="mt-3 text-xs text-slate-500">Pour annuler une séance ou indiquer un remplaçant, passez par la page Séances.</p>
          </Card>
        </aside>
      </div>
      {admin && (
        <details className="rounded-xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold">Modifier le créneau</summary>
          <ActionForm action={saveGroup.bind(null, g.id)} submit="Enregistrer" className="mt-4"><GroupFields g={g} seasons={seasons} staff={staff} facilities={facilities} /></ActionForm>
          <form action={toggleGroup.bind(null, g.id)} className="mt-3"><button data-confirm="Suspendre ou réactiver ce créneau ? Suspendu, ses séances à venir sont supprimées." className="text-xs text-slate-500 hover:underline">{g.active ? "Suspendre le créneau" : "Réactiver le créneau"}</button></form>
        </details>
      )}
    </div>
  );
}
