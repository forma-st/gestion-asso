import Link from "next/link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { eur, longDate, MEMBERSHIP_STATUSES, time } from "@/lib/format";
import { RsvpButtons } from "@/components/RsvpButtons";
import { ActionForm } from "@/components/ActionForm";
import { linkMyMember } from "./actions";

export const metadata = { title: "Mon espace" };

export default async function Espace() {
  const u = await requireMember();
  const season = await currentSeason();
  if (!u.memberId) return <div className="card p-6 text-center"><h1 className="text-xl font-semibold">Bonjour {u.name.split(" ")[0]} </h1><p className="mt-2 text-sm text-slate-500">Votre compte n&apos;est pas encore relié à une fiche adhérent. Si vous pratiquez aussi, reliez-le pour voir vos cours, vos réponses et vos attestations.</p><ActionForm action={linkMyMember} submit="Relier à ma fiche adhérent" className="mt-4 flex flex-col items-center gap-2">{null}</ActionForm>{u.role !== "ADHERENT" && <Link href="/gestion" className="btn-secondary mt-3">Aller à la gestion</Link>}</div>;
  const m = await db.member.findUniqueOrThrow({ where: { id: u.memberId }, include: {
    enrollments: { where: { status: { in: ["ACTIF", "ESSAI", "ATTENTE"] }, group: { active: true, season: { end: { gte: new Date() } } } }, include: { group: { include: { facility: true, intervenant: { select: { name: true } }, channel: { select: { id: true } } } } } },
    memberships: { where: { status: { not: "ANNULEE" } }, orderBy: { createdAt: "desc" }, take: 2, include: { season: true, payments: true } },
    rsvps: { where: { session: { start: { gte: new Date() } } } },
    cards: { where: { status: "ACTIVE", seasonId: season?.id ?? "" }, select: { total: true, used: true } },
    attendances: { where: { present: true, session: { start: { gte: season?.start ?? new Date(0) } } }, select: { id: true } },
  } });
  const groupIds = m.enrollments.filter((e) => e.status !== "ATTENTE").map((e) => e.groupId);
  const [sessions, events, ann] = await Promise.all([
    db.session.findMany({ where: { groupId: { in: groupIds }, end: { gte: new Date() } }, orderBy: { start: "asc" }, take: 6, include: { group: { select: { name: true, color: true } } } }),
    db.event.findMany({ where: { end: { gte: new Date() } }, orderBy: { start: "asc" }, take: 3 }),
    db.message.findMany({ where: { channel: { kind: "ANNONCES", members: { some: { userId: u.id } } } }, orderBy: { createdAt: "desc" }, take: 2, include: { channel: { select: { id: true } } } }),
  ]);
  const ms = m.memberships[0];
  // les chèques déjà remis (encaissés plus tard) ne sont pas un « reste à payer »
  const due = ms ? ms.total - ms.discount - ms.payments.filter((p) => p.paidAt || p.dueDate || ["CHEQUE", "CHEQUES_VACANCES", "PASS_SPORT"].includes(p.method)).reduce((a, p) => a + p.amount, 0) : 0;
  const nextBy = new Map<string, string>();
  for (const s of sessions) if (s.groupId && !nextBy.has(s.groupId)) nextBy.set(s.groupId, s.id);
  const first = sessions.find((x) => x.status !== "ANNULEE") ?? null;
  const rest = sessions.filter((x) => x.id !== first?.id);
  return (
    <div className="space-y-7">
      <div><h1 className="text-[1.9rem] leading-tight">Bonjour {m.firstName}</h1><p className="text-slate-500">{m.attendances.length ? `${m.attendances.length} séance${m.attendances.length > 1 ? "s" : ""} cette saison` : "Bienvenue dans votre espace"}</p></div>
      {ms && (ms.status !== "VALIDEE" || due > 0.01) && (
        <Link href={`/renouveler/${ms.token}`} className="flex items-center gap-3 rounded-xl border-l-4 border-amber-500 bg-white p-4 ring-1 ring-slate-200">
          <span className="flex-1"><b>Adhésion {ms.season.label} : {MEMBERSHIP_STATUSES[ms.status].label.toLowerCase()}</b>{due > 0.01 && <span className="block text-sm text-slate-600">Reste à régler : {eur(due)}</span>}</span><span className="text-sm font-semibold text-link-600">Finaliser</span>
        </Link>
      )}
      {m.cards.length > 0 && (() => { const total = m.cards.reduce((a, c) => a + c.total, 0), left = m.cards.reduce((a, c) => a + c.total - c.used, 0); return (
        <section aria-labelledby="carte" className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <p id="carte" className="text-sm font-semibold text-slate-600">Ma carte de séances</p>
          <p className="mt-1 text-2xl">{left > 0 ? `${left} séance${left > 1 ? "s" : ""} restante${left > 1 ? "s" : ""}` : "Carte terminée"}<span className="text-base text-slate-500"> sur {total}</span></p>
          <div className="mt-3 flex gap-0.5" aria-hidden>{Array.from({ length: total }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < total - left ? "bg-slate-200" : "bg-emerald-500"}`} />)}</div>
          {left <= 1 && <p className="mt-2 text-sm text-slate-600">{left === 0 ? "Pour continuer, demandez une nouvelle carte au bureau ou à votre intervenant." : "Plus qu'une séance : pensez à reprendre une carte."}</p>}
        </section>); })()}
      {first && (() => { const mine = m.rsvps.find((r) => r.sessionId === first.id)?.answer ?? null; return (
        <section aria-labelledby="prochain" className="rounded-2xl bg-white p-5 ring-1 ring-slate-200" style={{ boxShadow: `inset 4px 0 0 ${first.group?.color ?? "var(--color-brand-600)"}` }}>
          <p id="prochain" className="text-sm font-semibold text-slate-600">Mon prochain cours</p>
          <h2 className="mt-1 text-2xl">{first.group?.name}</h2>
          <p className="mt-0.5 text-lg first-letter:uppercase">{longDate(first.start)} à {time(first.start)}</p>
          {first.replacement && <p className="mt-1 text-sm text-amber-800">Cours assuré par {first.replacement}</p>}
          {first.note && <p className="mt-1 text-sm text-slate-600">{first.note}</p>}
          <p className="mt-4 mb-2 text-sm text-slate-600">Vous venez ?</p>
          <RsvpButtons sessionId={first.id} answer={mine} />
        </section>); })()}
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-600">{first ? "Ensuite" : "Mes prochains cours"}</h2>
        {rest.map((s) => { const mine = m.rsvps.find((r) => r.sessionId === s.id)?.answer ?? null; const cancelled = s.status === "ANNULEE"; return (
          <div key={s.id} className={`rounded-xl bg-white p-4 ring-1 ring-slate-200 ${cancelled ? "opacity-60" : ""}`} style={{ boxShadow: `inset 3px 0 0 ${s.group?.color}` }}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3"><b className={cancelled ? "line-through" : ""}>{s.group?.name}</b><span className="text-sm first-letter:uppercase text-slate-600 inline-block">{longDate(s.start)}, {time(s.start)}</span></div>
            {s.replacement && <p className="text-sm text-amber-800">Cours assuré par {s.replacement}</p>}
            {cancelled ? <p className="mt-1 text-sm font-semibold text-rose-700">Séance annulée{s.note && s.note !== "Annulée" ? ` : ${s.note}` : ""}</p> : <div className="mt-3"><RsvpButtons sessionId={s.id} answer={mine} compact /></div>}
          </div>); })}
        {!sessions.length && <p className="rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-slate-200">Aucun cours à venir pour le moment. Les prochaines séances apparaîtront ici dès qu&apos;elles seront planifiées.</p>}
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-600">Mes groupes</h2>
        {m.enrollments.map((e) => <Link key={e.id} href={e.group.channel ? `/espace/messages/${e.group.channel.id}` : "/espace/messages"} className="flex items-center gap-3 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: e.group.color }} /><span className="flex-1"><b>{e.group.name}</b><span className="block text-xs text-slate-500">{e.group.facility?.name}{e.group.intervenant ? `, ${e.group.intervenant.name}` : ""}{e.status === "ATTENTE" ? ", liste d'attente" : e.status === "ESSAI" ? ", essai" : ""}</span></span><span className="text-xs font-semibold text-link-600">Discussion</span></Link>)}
        {!m.enrollments.length && <p className="text-sm text-slate-500">Vous n&apos;êtes inscrit(e) à aucun cours.</p>}
      </section>
      {ann.length > 0 && <section className="space-y-2"><h2 className="text-base font-semibold text-slate-600">Annonces du bureau</h2>{ann.map((x) => <Link key={x.id} href={`/espace/messages/${x.channel.id}`} className="block whitespace-pre-line rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">{x.body.slice(0, 240)}</Link>)}</section>}
      {events.length > 0 && <section className="space-y-2"><h2 className="text-base font-semibold text-slate-600">Événements</h2>{events.map((e) => <Link key={e.id} href={`/evenements/${e.id}`} className="flex items-center gap-3 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200"><span className="flex-1"><b>{e.title}</b><span className="block text-xs first-letter:uppercase text-slate-500">{longDate(e.start)}, {time(e.start)}</span></span>{e.openRegistration && <span className="text-xs font-semibold text-link-600">S&apos;inscrire</span>}</Link>)}</section>}
    </div>
  );
}
