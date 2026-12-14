import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { longDate, time } from "@/lib/format";
import { type Log, type Person, PATHOLOGIES, STOP_SIGNS, logAccess, requireSante, sdb, unseal } from "@/lib/sante";
import { Back, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { saveSheet } from "../../creneaux/actions";

export const metadata = { title: "Pointage sport santé" };

export default async function Feuille({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ plus?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const me = await requireSante();
  const se = await db.session.findUnique({ where: { id }, include: { group: { select: { id: true, name: true, apa: true, intervenantId: true } } } });
  if (!se?.group?.apa || (!isAdmin(me) && se.group.intervenantId !== me.id)) notFound();
  const g = se.group;
  const dayStart = new Date(se.start); dayStart.setHours(0, 0, 0, 0);
  const [rows, logs, plan] = await Promise.all([
    sdb.beneficiary.findMany({ where: { status: { in: ["CONTACT", "BILAN", "EN_COURS"] } }, select: { id: true, enc: true, groupIds: true } }),
    sdb.sessionLog.findMany({ where: { sessionId: id } }),
    db.sessionPlan.findFirst({ where: { groupId: g.id, date: { gte: dayStart, lt: new Date(dayStart.getTime() + 864e5) } }, select: { id: true, title: true } }),
  ]);
  await logAccess(me.id, null, `feuille de séance ${g.name}`);
  const logged = new Map(logs.map((l) => [l.beneficiaryId, { present: l.present, ...unseal<Log>(l.enc) }]));
  const all = rows.map((b) => ({ id: b.id, p: unseal<Person>(b.enc), mine: b.groupIds.split(",").includes(g.id) })).sort((a, b) => a.p.lastName.localeCompare(b.p.lastName));
  // inscrits du créneau, personnes déjà notées (venues en rattrapage) et, sur demande, toutes les autres
  const list = all.filter((x) => x.mine || logged.has(x.id) || sp.plus === "1");
  const missing = all.length - list.length;

  return (
    <div className="max-w-5xl space-y-6">
      <Back href={`/gestion/sport-sante/creneaux/${g.id}`}>{g.name}</Back>
      <PageHeader title={`Séance du ${longDate(se.start)}`} subtitle={`${g.name}, ${time(se.start)}–${time(se.end)}${se.status === "ANNULEE" ? ", séance annulée" : ""}`}
        actions={plan ? <Link href={`/gestion/fiches/${plan.id}`} className="btn-secondary">Fiche : {plan.title}</Link> : <Link href="/gestion/fiches" className="btn-secondary">Préparer la fiche de séance</Link>} />

      <Card title="Feuille de présence" actions={<span className="text-xs text-slate-500">Effort perçu sur l&apos;échelle de Borg (6 à 20), douleur de 0 à 10</span>}>
        {list.length ? (
          <ActionForm action={saveSheet.bind(null, id)} submit="Enregistrer la séance" className="space-y-1">
            <ul className="divide-y divide-slate-100">
              {list.map((x) => { const l = logged.get(x.id); const path = x.p.pathologies.map((k) => PATHOLOGIES[k]?.label).filter(Boolean); return (
                <li key={x.id} className="grid gap-2 py-3 text-sm xl:grid-cols-[13rem_minmax(0,1fr)]">
                  <input type="hidden" name="ids" value={x.id} />
                  <div>
                    <Link href={`/gestion/sport-sante/${x.id}`} className="font-semibold text-link-600 hover:underline">{x.p.firstName} {x.p.lastName}</Link>
                    {!x.mine && <span className="ml-1 text-xs text-slate-500">(hors créneau)</span>}
                    {path.length > 0 && <span className="block text-xs text-slate-600">{path.join(", ")}</span>}
                    {x.p.contraindications && <span className="block text-xs text-rose-700">{x.p.contraindications}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex gap-4">
                      <label className="flex min-h-11 items-center gap-1.5"><input type="radio" name={`${x.id}_present`} value="oui" defaultChecked={l?.present === true} className="h-5 w-5" /> présent</label>
                      <label className="flex min-h-11 items-center gap-1.5"><input type="radio" name={`${x.id}_present`} value="non" defaultChecked={l?.present === false} className="h-5 w-5" /> absent</label>
                    </span>
                    <input name={`${x.id}_borg`} type="number" min={6} max={20} inputMode="numeric" defaultValue={l?.borg ?? ""} className="input w-24" placeholder="Borg" aria-label={`Effort perçu, ${x.p.firstName}`} />
                    <input name={`${x.id}_pain`} type="number" min={0} max={10} inputMode="numeric" defaultValue={l?.pain ?? ""} className="input w-24" placeholder="Douleur" aria-label={`Douleur, ${x.p.firstName}`} />
                    <select name={`${x.id}_tolerance`} defaultValue={l?.tolerance ?? ""} className="input w-36" aria-label={`Tolérance, ${x.p.firstName}`}><option value="">Tolérance</option><option>Bonne</option><option>Moyenne</option><option>Mauvaise</option></select>
                    <input name={`${x.id}_incident`} defaultValue={l?.incident ?? ""} className="input min-w-[12rem] flex-1" placeholder="Incident, remarque" aria-label={`Incident ou remarque, ${x.p.firstName}`} />
                  </div>
                </li>); })}
            </ul>
          </ActionForm>
        ) : <Empty>Personne n&apos;est inscrit à ce créneau. Inscrivez les personnes depuis la page du créneau.</Empty>}
        {missing > 0 && <p className="mt-3 text-sm"><Link href="?plus=1" className="text-link-600 hover:underline">Ajouter une personne venue hors de son créneau ({missing} autre{missing > 1 ? "s" : ""})</Link></p>}
      </Card>

      <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{STOP_SIGNS}</p>
    </div>
  );
}
