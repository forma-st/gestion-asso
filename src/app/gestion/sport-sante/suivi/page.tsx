import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { date, fromParis, parisParts } from "@/lib/format";
import { type Log, type Person, logAccess, requireSante, sdb, unseal } from "@/lib/sante";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Suivi des séances sport santé" };

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const day = (d: Date) => parisParts(d).key;
const short = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });

export default async function Suivi({ searchParams }: { searchParams: Promise<{ g?: string; du?: string; au?: string }> }) {
  const me = await requireSante();
  const sp = await searchParams;
  const now = new Date();
  const from = sp.du && /^\d{4}-\d{2}-\d{2}$/.test(sp.du) ? fromParis(sp.du) : new Date(now.getTime() - 56 * 864e5);
  const to = sp.au && /^\d{4}-\d{2}-\d{2}$/.test(sp.au) ? fromParis(sp.au, "23:59") : now;

  const groups = await db.group.findMany({ where: { apa: true, ...(isAdmin(me) ? {} : { intervenantId: me.id }) }, orderBy: [{ active: "desc" }, { weekday: "asc" }], select: { id: true, name: true, color: true } });
  const shown = sp.g ? groups.filter((g) => g.id === sp.g) : groups;
  const sessions = await db.session.findMany({ where: { groupId: { in: shown.map((g) => g.id) }, start: { gte: from, lte: to } }, orderBy: { start: "asc" }, select: { id: true, start: true, status: true, groupId: true } });
  const [people, logs] = await Promise.all([
    sdb.beneficiary.findMany({ select: { id: true, enc: true, status: true, groupIds: true } }),
    sdb.sessionLog.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: "asc" } }),
  ]);
  await logAccess(me.id, null, "suivi des séances");
  const person = new Map(people.map((b) => [b.id, { ...b, p: unseal<Person>(b.enc) }]));
  const L = logs.map((l) => ({ ...l, d: unseal<Log>(l.enc) }));
  const bySession = new Map<string, typeof L>();
  for (const l of L) if (l.sessionId) bySession.set(l.sessionId, [...(bySession.get(l.sessionId) ?? []), l]);
  const sids = new Set(sessions.map((x) => x.id));
  // sans filtre de créneau, on garde aussi les séances notées à la main dans le dossier
  const scoped = L.filter((l) => (l.sessionId ? sids.has(l.sessionId) : !sp.g));

  const held = sessions.filter((x) => x.status !== "ANNULEE" && x.start < now);
  const pointed = held.filter((x) => bySession.has(x.id));
  const pres = scoped.filter((l) => l.present);
  const incidents = scoped.filter((l) => l.d.incident).reverse();

  // par personne : assiduité, effort et douleur, absences consécutives
  const ids = [...new Set([...scoped.map((l) => l.beneficiaryId), ...people.filter((b) => b.status === "EN_COURS" && shown.some((g) => b.groupIds.split(",").includes(g.id))).map((b) => b.id)])];
  const rows = ids.map((id) => {
    const mine = scoped.filter((l) => l.beneficiaryId === id), p = mine.filter((l) => l.present);
    const borg = p.map((l) => l.d.borg).filter((v): v is number => v != null), pain = p.map((l) => l.d.pain).filter((v): v is number => v != null);
    let streak = 0; for (const l of [...mine].reverse()) { if (l.present) break; streak++; }
    return { id, b: person.get(id), n: mine.length, present: p.length, borg: avg(borg), pain: avg(pain), painFirst: pain[0], painLast: pain.at(-1), streak, last: p.at(-1)?.date };
  }).filter((r) => r.b).sort((a, b) => a.b!.p.lastName.localeCompare(b.b!.p.lastName));

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Suivi des séances" subtitle="Assiduité, effort perçu et douleur, séance par séance et personne par personne." />

      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">Créneau</span><select name="g" defaultValue={sp.g ?? ""} className="input"><option value="">Tous les créneaux</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label><span className="label">Du</span><input name="du" type="date" defaultValue={day(from)} className="input" /></label>
        <label><span className="label">Au</span><input name="au" type="date" defaultValue={day(to)} className="input" /></label>
        <button className="btn-secondary">Afficher</button>
      </form>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-slate-500">Séances pointées</div><div className="text-2xl font-semibold tabular-nums">{pointed.length} <span className="text-base font-normal text-slate-500">/ {held.length}</span></div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Assiduité</div><div className="text-2xl font-semibold tabular-nums">{scoped.length ? `${Math.round((pres.length / scoped.length) * 100)} %` : "—"}</div><div className="text-xs text-slate-500">{pres.length} présence(s)</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Effort perçu moyen</div><div className="text-2xl font-semibold tabular-nums">{avg(pres.map((l) => l.d.borg).filter((v): v is number => v != null)) ?? "—"}</div><div className="text-xs text-slate-500">échelle de Borg 6 à 20</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Incidents</div><div className={`text-2xl font-semibold tabular-nums ${incidents.length ? "text-rose-700" : ""}`}>{incidents.length}</div></div>
      </div>

      {shown.map((g) => { const ss = sessions.filter((x) => x.groupId === g.id); const inG = rows.filter((r) => r.b!.groupIds.split(",").includes(g.id) || ss.some((x) => bySession.get(x.id)?.some((l) => l.beneficiaryId === r.id))); return (
        <Card key={g.id} title={g.name} actions={<Link href={`/gestion/sport-sante/creneaux/${g.id}`} className="text-xs text-link-600 hover:underline">Le créneau</Link>}>
          {ss.length && inG.length ? (
            <div className="-mx-2 overflow-x-auto">
              <table className="text-sm">
                <thead><tr className="text-xs text-slate-500">
                  <th className="sticky left-0 bg-white px-2 py-2 text-left font-medium">Personne</th>
                  {ss.map((x) => <th key={x.id} className="px-1 font-medium"><Link href={`/gestion/sport-sante/seance/${x.id}`} className={`block w-10 hover:text-link-600 ${x.status === "ANNULEE" ? "line-through" : ""}`} title={x.status === "ANNULEE" ? "séance annulée" : "ouvrir la feuille"}>{short.format(x.start)}</Link></th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {inG.map((r) => (
                    <tr key={r.id}>
                      <td className="sticky left-0 bg-white px-2 py-1.5 whitespace-nowrap"><Link href={`/gestion/sport-sante/${r.id}`} className="text-link-600 hover:underline">{r.b!.p.firstName} {r.b!.p.lastName}</Link></td>
                      {ss.map((x) => { const l = bySession.get(x.id)?.find((y) => y.beneficiaryId === r.id); return (
                        <td key={x.id} className="px-1 text-center" title={l ? [l.present ? "présent" : "absent", l.d.borg != null && `Borg ${l.d.borg}`, l.d.pain != null && `douleur ${l.d.pain}/10`, l.d.incident].filter(Boolean).join(", ") : x.status === "ANNULEE" ? "annulée" : x.start > now ? "à venir" : "non pointé"}>
                          {l ? <span className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-semibold ${l.d.incident ? "bg-rose-100 text-rose-700" : l.present ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>{l.present ? (l.d.borg ?? "✓") : "abs"}</span> : <span className="text-slate-300">·</span>}
                        </td>); })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 px-2 text-xs text-slate-500">Case verte : présent, avec l&apos;effort perçu noté. Case rouge : incident. Survolez une case pour le détail ; cliquez une date pour ouvrir la feuille.</p>
            </div>
          ) : <Empty>Rien sur cette période.</Empty>}
        </Card>); })}

      <Card title="Par personne">
        {rows.length ? (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="px-2 py-2 font-medium">Personne</th><th className="px-2 text-right font-medium">Assiduité</th><th className="px-2 text-right font-medium">Borg moyen</th><th className="px-2 text-right font-medium">Douleur</th><th className="px-2 font-medium">Dernière venue</th><th className="px-2 font-medium" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2 py-2"><Link href={`/gestion/sport-sante/${r.id}`} className="font-medium text-link-600 hover:underline">{r.b!.p.lastName.toUpperCase()} {r.b!.p.firstName}</Link></td>
                    <td className="px-2 text-right tabular-nums">{r.n ? `${Math.round((r.present / r.n) * 100)} %` : "—"} <span className="text-xs text-slate-500">({r.present}/{r.n})</span></td>
                    <td className="px-2 text-right tabular-nums">{r.borg ?? "—"}</td>
                    <td className="px-2 text-right tabular-nums">{r.pain ?? "—"}{r.painFirst != null && r.painLast != null && r.painFirst !== r.painLast && <span className={`ml-1 text-xs ${r.painLast < r.painFirst ? "text-emerald-700" : "text-rose-700"}`}>{r.painFirst} → {r.painLast}</span>}</td>
                    <td className="px-2 text-slate-600">{r.last ? date(r.last) : "—"}</td>
                    <td className="px-2">{r.streak >= 2 ? <Badge className="bg-amber-100 text-amber-800">{r.streak} absences de suite, à relancer</Badge> : r.n === 0 ? <Badge className="bg-slate-100 text-slate-600">aucune séance notée</Badge> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Aucune personne suivie sur cette période.</Empty>}
      </Card>

      {incidents.length > 0 && (
        <Card title="Incidents et remarques">
          <ul className="divide-y divide-slate-100 text-sm">
            {incidents.map((l) => { const b = person.get(l.beneficiaryId); return (
              <li key={l.id} className="flex flex-wrap gap-x-3 py-2"><span className="w-24 tabular-nums text-slate-500">{date(l.date)}</span><Link href={`/gestion/sport-sante/${l.beneficiaryId}`} className="font-medium text-link-600 hover:underline">{b?.p.firstName} {b?.p.lastName}</Link><span className="flex-1 text-rose-700">{l.d.incident}</span></li>); })}
          </ul>
        </Card>
      )}
    </div>
  );
}
