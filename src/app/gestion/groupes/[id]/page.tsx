import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date, longDate, time, WEEKDAYS } from "@/lib/format";
import { Back, Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { GroupFields } from "@/components/GroupFields";
import { addParticipant, addToGroup, regenerate, saveGroup, toggleGroup } from "../actions";
import { setEnrollment } from "../../adherents/actions";

export const metadata = { title: "Cours" };

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const g = await db.group.findUnique({ where: { id }, include: {
    season: true, intervenant: true, facility: true, channel: true, contracts: { where: { clientId: { not: null } }, include: { client: { select: { id: true, name: true } } } },
    enrollments: { include: { member: { include: { client: { select: { id: true, name: true } } } } }, orderBy: { member: { lastName: "asc" } } },
    sessions: { orderBy: { start: "asc" }, include: { attendances: { select: { memberId: true, present: true } }, rsvps: { select: { memberId: true, answer: true } } } },
  } });
  if (!g) notFound();
  if (g.apa) redirect(`/gestion/sport-sante/creneaux/${g.id}`); // inscriptions et pointage dans la base santé
  const admin = isAdmin(me);
  if (!admin && g.intervenantId !== me.id) notFound();
  const now = new Date();
  const active = g.enrollments.filter((e) => e.status === "ACTIF" || e.status === "ESSAI");
  const past = g.sessions.filter((s) => s.start <= now && s.status === "PREVUE");
  const next = g.sessions.find((s) => s.end >= now && s.status === "PREVUE");
  const upcoming = g.sessions.filter((s) => s.end >= now).slice(0, 8);
  const shown = past.slice(-16);
  const clientIds = [...new Set(g.contracts.map((k) => k.clientId!))];
  const [seasons, staff, facilities, candidates] = admin ? await Promise.all([
    db.season.findMany({ orderBy: { start: "desc" }, select: { id: true, label: true } }),
    db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] }, active: true }, select: { id: true, name: true } }),
    db.facility.findMany({ where: { active: true }, select: { id: true, name: true } }),
    db.member.findMany({ where: { archived: false, enrollments: { none: { groupId: id } }, OR: [{ clientId: null }, { clientId: { in: clientIds } }] }, orderBy: [{ lastName: "asc" }], select: { id: true, firstName: true, lastName: true }, take: 1000 }),
  ]) : [[], [], [], []];
  const rate = (mid: string) => { const n = past.filter((s) => s.attendances.some((a) => a.memberId === mid && a.present)).length; const t = past.filter((s) => s.attendances.length).length; return t ? Math.round((n / t) * 100) : null; };
  return (
    <div className="max-w-6xl space-y-5">
      <Back href="/gestion/groupes">Cours et groupes</Back>
      <PageHeader title={g.name} subtitle={<span className="flex flex-wrap items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: g.color }} />{WEEKDAYS[g.weekday]} {g.startTime}–{g.endTime}, {g.facility?.name ?? "lieu à définir"}, {g.intervenant?.name ?? "intervenant à définir"}, saison {g.season.label}{!g.active && <Badge className="bg-slate-100 text-slate-600">suspendu</Badge>}</span>}
        actions={<>{next && <Link href={`/pointage?s=${next.id}`} className="btn-primary">Pointer la prochaine séance</Link>}{g.channel && <Link href={`/gestion/messages/${g.channel.id}`} className="btn-secondary">Discussion du groupe</Link>}</>} />

      {next && (
        <Card title={`Prochaine séance : ${longDate(next.start)} à ${time(next.start)}`}>
          <div className="flex flex-wrap gap-6 text-sm">
            <div><div className="text-2xl font-semibold text-emerald-700">{next.rsvps.filter((r) => r.answer === "OUI").length}</div>viennent</div>
            <div><div className="text-2xl font-semibold text-rose-600">{next.rsvps.filter((r) => r.answer === "NON").length}</div>absents</div>
            <div><div className="text-2xl font-semibold text-slate-400">{active.length - next.rsvps.length}</div>sans réponse</div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">{active.map((e) => { const r = next.rsvps.find((x) => x.memberId === e.memberId)?.answer; return <span key={e.id} className={`rounded-full px-2 py-0.5 ${r === "OUI" ? "bg-emerald-100 text-emerald-800" : r === "NON" ? "bg-rose-100 text-rose-700 line-through" : "bg-slate-100 text-slate-500"}`}>{e.member.firstName} {e.member.lastName[0]}.</span>; })}</div>
        </Card>
      )}

      <Card title={`Inscrits (${active.length}${g.capacity ? ` / ${g.capacity}` : ""}) et assiduité`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-3">Personne</th><th className="pr-3">Statut</th><th className="pr-3">Assiduité</th>{shown.map((s) => <th key={s.id} className="px-0.5 text-center font-normal" title={date(s.start)}>{new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(s.start)}</th>)}<th></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {g.enrollments.filter((e) => e.status !== "ARRETE").map((e) => { const r = rate(e.memberId); return (
                <tr key={e.id}>
                  <td className="py-1.5 pr-3"><Link href={`/gestion/adherents/${e.memberId}`} className="hover:underline">{e.member.lastName} {e.member.firstName}</Link>{e.member.client && <Badge className="ml-2 bg-slate-100 text-slate-600">{e.member.client.name}</Badge>}</td>
                  <td className="pr-3"><Badge className={e.status === "ACTIF" ? "bg-emerald-100 text-emerald-700" : e.status === "ATTENTE" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}>{e.status === "ACTIF" ? "inscrit" : e.status === "ATTENTE" ? "attente" : "essai"}</Badge></td>
                  <td className="pr-3 tabular-nums">{r == null ? "—" : <span className={r < 50 ? "text-amber-700" : ""}>{r} %</span>}</td>
                  {shown.map((s) => { const a = s.attendances.find((x) => x.memberId === e.memberId); return <td key={s.id} className="px-0.5 text-center">{a ? (a.present ? <span className="font-semibold text-emerald-700" title="présent" aria-label="présent">✓</span> : <span className="text-rose-700" title="absent" aria-label="absent">✕</span>) : <span className="text-slate-400" aria-label="non pointé">·</span>}</td>; })}
                  <td className="pl-2 text-right text-xs">{e.status !== "ACTIF" && <form action={setEnrollment.bind(null, e.id, "ACTIF")} className="inline"><button className="text-link-600 hover:underline">inscrire</button></form>} <form action={setEnrollment.bind(null, e.id, "ARRETE")} className="inline"><button data-confirm="Retirer cette personne du cours ?" className="text-slate-500 hover:text-rose-600">retirer</button></form></td>
                </tr>); })}
            </tbody>
          </table>
        </div>
        {active.length > 0 && <p className="mt-3 text-sm"><a href={`mailto:?bcc=${active.map((e) => e.member.email).filter(Boolean).join(",")}`} className="text-link-600 hover:underline">Écrire aux inscrits</a>, <a href={`/api/export/emargement/${g.id}`} target="_blank" className="text-link-600 hover:underline">Feuille d&apos;émargement PDF</a></p>}
        {admin && <ActionForm action={addToGroup.bind(null, g.id)} submit="Ajouter" small reset className="mt-3 flex flex-wrap items-end gap-2"><select name="memberId" aria-label="Personne à ajouter" className="input max-w-xs"><option value="">Ajouter une personne déjà enregistrée…</option>{candidates.map((m) => <option key={m.id} value={m.id}>{m.lastName} {m.firstName}</option>)}</select><select name="status" aria-label="Statut" className="input max-w-[11rem]"><option value="ACTIF">inscrit</option><option value="ESSAI">essai</option><option value="ATTENTE">liste d&apos;attente</option></select></ActionForm>}
        {(admin || g.intervenantId === me.id) && (
          <details className="mt-3 rounded-xl ring-1 ring-slate-200" open={g.enrollments.length === 0 && clientIds.length > 0}>
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Ajouter un participant non adhérent{clientIds.length ? ` (${g.contracts[0].client!.name})` : ""}</summary>
            <div className="border-t border-slate-100 p-3">
              <p className="mb-2 text-xs text-slate-500">Pour un cours donné à une autre structure : la personne est pointée et suivie ici, sans adhésion ni cotisation, et n&apos;apparaît pas dans la liste des adhérents.</p>
              <ActionForm action={addParticipant.bind(null, g.id)} submit="Ajouter au cours" small reset className="grid gap-2 sm:grid-cols-2">
                <input name="firstName" required placeholder="Prénom" className="input" maxLength={80} />
                <input name="lastName" required placeholder="Nom" className="input" maxLength={80} />
                <input name="phone" placeholder="Téléphone (facultatif)" className="input" maxLength={40} />
                <input name="email" type="email" placeholder="E-mail (facultatif)" className="input" maxLength={200} />
                <input name="notes" placeholder="Précautions, remarques (facultatif)" className="input sm:col-span-2" maxLength={1000} />
                {clientIds.length > 1 && <select name="clientId" className="input">{[...new Map(g.contracts.map((k) => [k.clientId, k.client!.name])).entries()].map(([cid, n]) => <option key={cid} value={cid!}>{n}</option>)}</select>}
                {clientIds.length === 0 && <p className="text-xs text-amber-700 sm:col-span-2">Ce cours n&apos;est rattaché à aucun client. Créez d&apos;abord sa facturation mensuelle (Facturation, Facturer un cours chaque mois) en choisissant ce cours.</p>}
              </ActionForm>
            </div>
          </details>
        )}
      </Card>

      <Card title="Séances à venir" actions={admin && <form action={regenerate.bind(null, g.id)}><button className="text-sm text-link-600 hover:underline">Compléter la saison</button></form>}>
        <ul className="divide-y divide-slate-100 text-sm">{upcoming.map((s) => <li key={s.id} className={`flex items-center gap-3 py-1.5 ${s.status === "ANNULEE" ? "text-slate-400 line-through" : ""}`}><span className="w-48">{longDate(s.start)}</span><span>{time(s.start)}–{time(s.end)}</span>{s.replacement && <span className="text-xs text-amber-700">remplacé par {s.replacement}</span>}{s.note && <span className="text-xs text-slate-500">{s.note}</span>}<span className="ml-auto text-xs">{s.rsvps.filter((r) => r.answer === "OUI").length} oui, {s.rsvps.filter((r) => r.answer === "NON").length} non</span></li>)}</ul>
        <p className="mt-2 text-xs text-slate-500">{g.sessions.length} séances sur la saison, {past.length} passées, annulations et remplacements dans <Link href="/gestion/planning" className="underline">Séances</Link>.</p>
      </Card>

      {admin && (
        <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold">Modifier le cours</summary>
          <div className="border-t border-slate-100 p-5"><ActionForm action={saveGroup.bind(null, g.id)} submit="Enregistrer"><GroupFields g={g} seasons={seasons} staff={staff} facilities={facilities} /></ActionForm>
            <form action={toggleGroup.bind(null, g.id)} className="mt-3"><button data-confirm="Suspendre ou réactiver ce cours ? Suspendu, ses séances à venir sont supprimées." className="text-xs text-slate-500 hover:underline">{g.active ? "Suspendre ce cours (supprime les séances futures non pointées)" : "Réactiver"}</button></form></div>
        </details>
      )}
    </div>
  );
}
