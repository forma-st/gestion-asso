import Link from "next/link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { eur, longDate, MEMBERSHIP_STATUSES, time } from "@/lib/format";
import { RsvpButtons } from "@/components/RsvpButtons";

export const metadata = { title: "Mon espace" };

export default async function Espace() {
  const u = await requireMember();
  const season = await currentSeason();
  if (!u.memberId) return <div className="card p-6 text-center"><h1 className="text-xl font-semibold">Bonjour {u.name.split(" ")[0]} 👋</h1><p className="mt-2 text-sm text-slate-500">Votre compte n&apos;est pas relié à une fiche adhérent.</p>{u.role !== "ADHERENT" && <Link href="/gestion" className="btn-primary mt-4">Aller à la gestion</Link>}</div>;
  const m = await db.member.findUniqueOrThrow({ where: { id: u.memberId }, include: {
    enrollments: { where: { status: { in: ["ACTIF", "ESSAI", "ATTENTE"] }, group: { active: true, season: { end: { gte: new Date() } } } }, include: { group: { include: { facility: true, intervenant: { select: { name: true } }, channel: { select: { id: true } } } } } },
    memberships: { where: { status: { not: "ANNULEE" } }, orderBy: { createdAt: "desc" }, take: 2, include: { season: true, payments: true } },
    rsvps: { where: { session: { start: { gte: new Date() } } } },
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
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-semibold">Bonjour {m.firstName} 👋</h1><p className="text-sm text-slate-500">{m.attendances.length} séance(s) cette saison · merci pour votre fidélité !</p></div>
      {ms && (ms.status !== "VALIDEE" || due > 0.01) && (
        <Link href={`/renouveler/${ms.token}`} className="block rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          <b>Adhésion {ms.season.label} : {MEMBERSHIP_STATUSES[ms.status].label.toLowerCase()}</b>{due > 0.01 && ` · reste ${eur(due)}`}<span className="float-right">→</span>
        </Link>
      )}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Mes prochains cours</h2>
        {sessions.map((s) => { const mine = m.rsvps.find((r) => r.sessionId === s.id)?.answer ?? null; const cancelled = s.status === "ANNULEE"; return (
          <div key={s.id} className={`card border-l-4 p-4 ${cancelled ? "opacity-60" : ""}`} style={{ borderLeftColor: s.group?.color }}>
            <div className="flex items-baseline justify-between gap-2"><b>{s.group?.name}</b><span className="text-sm capitalize text-slate-500">{longDate(s.start)} · {time(s.start)}</span></div>
            {s.replacement && <p className="text-xs text-amber-700">Cours assuré par {s.replacement}</p>}
            {s.note && <p className="text-xs text-slate-500">{s.note}</p>}
            {cancelled ? <p className="mt-2 text-sm font-medium text-rose-600">❌ Séance annulée</p> : <div className="mt-3"><RsvpButtons sessionId={s.id} answer={mine} compact={nextBy.get(s.groupId!) !== s.id} /></div>}
          </div>); })}
        {!sessions.length && <p className="card p-4 text-sm text-slate-500">Aucun cours à venir.</p>}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Mes groupes</h2>
        {m.enrollments.map((e) => <Link key={e.id} href={e.group.channel ? `/espace/messages/${e.group.channel.id}` : "/espace/messages"} className="card flex items-center gap-3 p-3 text-sm"><span className="h-3 w-3 rounded-full" style={{ background: e.group.color }} /><span className="flex-1"><b>{e.group.name}</b><span className="block text-xs text-slate-500">{e.group.facility?.name}{e.group.intervenant ? ` · ${e.group.intervenant.name}` : ""}{e.status === "ATTENTE" ? " · liste d'attente" : e.status === "ESSAI" ? " · essai" : ""}</span></span><span className="text-xs text-link-600">💬 discussion</span></Link>)}
      </section>
      {ann.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Annonces</h2>{ann.map((x) => <Link key={x.id} href={`/espace/messages/${x.channel.id}`} className="card block whitespace-pre-line p-3 text-sm">📣 {x.body.slice(0, 240)}</Link>)}</section>}
      {events.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Événements</h2>{events.map((e) => <Link key={e.id} href={`/evenements/${e.id}`} className="card flex items-center gap-3 p-3 text-sm"><span>🎉</span><span className="flex-1"><b>{e.title}</b><span className="block text-xs capitalize text-slate-500">{longDate(e.start)} · {time(e.start)}</span></span>{e.openRegistration && <span className="text-xs text-link-600">s&apos;inscrire →</span>}</Link>)}</section>}
    </div>
  );
}
