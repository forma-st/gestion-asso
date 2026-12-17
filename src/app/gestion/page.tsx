import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { eur, fromParis, longDate, parisParts, time } from "@/lib/format";
import { Card } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { lucrativeRevenue } from "@/lib/invoices";

export const metadata = { title: "Tableau de bord" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ acces?: string }> }) {
  const me = await requireStaff();
  const { acces } = await searchParams;
  const admin = me.role === "ADMIN";
  const [a, season] = await Promise.all([getAsso(), currentSeason()]);
  const now = new Date(), in60 = new Date(Date.now() + 60 * 864e5);
  const mine = me.role === "INTERVENANT" ? { group: { intervenantId: me.id } } : {};
  // semaine en cours, du lundi au dimanche (heure de Paris)
  const tp = parisParts(now);
  const d0 = new Date(Date.UTC(tp.y, tp.m - 1, tp.d)); d0.setUTCDate(d0.getUTCDate() - ((d0.getUTCDay() || 7) - 1));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(d0); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
  const weekFrom = fromParis(days[0]), weekTo = fromParis(new Date(Date.parse(days[6]) + 864e5).toISOString().slice(0, 10));
  // tout part en même temps : une seule attente au lieu de trois
  const adminExtras = admin ? Promise.all([
    db.deadline.findMany({ where: { doneAt: null, dueDate: { lte: new Date(+now + 30 * 864e5) } }, orderBy: { dueDate: "asc" } }),
    db.invoice.count({ where: { kind: "FACTURE", status: "EMISE", dueDate: { lt: now } } }),
    db.payment.count({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, rejectedAt: null, dueDate: { lte: new Date(+now + 14 * 864e5) } } }),
    db.invoice.count({ where: { status: "BROUILLON", contractId: { not: null } } }),
    lucrativeRevenue(),
  ]) : Promise.resolve([[], 0, 0, 0, null] as const);
  const [sessions, members, pending, paid, toDeposit, dueSoon, agreements, docs, healthMissing, events, waiting] = await Promise.all([
    db.session.findMany({ where: { start: { gte: weekFrom, lt: weekTo }, groupId: { not: null }, ...mine }, orderBy: { start: "asc" }, take: 60, include: { group: { include: { _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } } } }, rsvps: { select: { answer: true } }, _count: { select: { attendances: true } } } }),
    season ? db.membership.count({ where: { seasonId: season.id, status: "VALIDEE" } }) : 0,
    admin && season ? db.membership.count({ where: { seasonId: season.id, status: { in: ["EN_ATTENTE", "PREINSCRIPTION"] } } }) : 0,
    admin && season ? db.payment.aggregate({ where: { paidAt: { not: null }, membership: { seasonId: season.id } }, _sum: { amount: true } }) : null,
    admin ? db.payment.count({ where: { method: { in: ["CHEQUE", "ESPECES", "CHEQUES_VACANCES"] }, depositedAt: null, OR: [{ paidAt: { not: null } }, { dueDate: { lte: now } }] } }) : 0,
    admin ? db.payment.count({ where: { paidAt: null, dueDate: { lte: now }, method: { notIn: ["CHEQUE", "PASS_SPORT"] } } }) : 0,
    admin ? db.agreement.findMany({ where: { endDate: { lte: in60 } }, include: { facility: true }, orderBy: { endDate: "asc" } }) : [],
    admin ? db.document.findMany({ where: { expiresAt: { lte: in60 }, category: { not: "CONVENTION" } }, orderBy: { expiresAt: "asc" } }) : [],
    season ? db.member.count({ where: { healthDocAt: null, memberships: { some: { seasonId: season.id, status: { not: "ANNULEE" } } } } }) : 0,
    db.event.findMany({ where: { end: { gte: now } }, orderBy: { start: "asc" }, take: 3, include: { _count: { select: { registrations: true } } } }),
    db.enrollment.count({ where: { status: "ATTENTE", group: { season: { current: true }, ...(me.role === "INTERVENANT" ? { intervenantId: me.id } : {}) } } }),
  ]);
  const [soonDeadlines, lateInvoices, debitsToPrepare, draftInvoices, lr] = await adminExtras;
  // agreements expirées depuis longtemps mais remplacées par une plus récente : on ne garde que la dernière par installation
  const lastAg = agreements.filter((g) => !agreements.some((o) => o.facilityId === g.facilityId && o.startDate > g.startDate));
  const alerts = [
    ...lastAg.map((g) => ({ k: `ag${g.id}`, href: `/gestion/installations/${g.facilityId}`, text: `Convention « ${g.facility.name} » : ${g.endDate! < now ? "expirée" : "expire"} le ${longDate(g.endDate!)}`, tone: g.endDate! < now ? "rose" : "amber" })),
    ...docs.map((d) => ({ k: `d${d.id}`, href: "/gestion/documents", text: `${d.title} : ${d.expiresAt! < now ? "expiré" : "échéance"} le ${longDate(d.expiresAt!)}`, tone: "amber" })),
    ...(toDeposit ? [{ k: "dep", href: "/gestion/paiements", text: `${toDeposit} chèque(s) / espèces à remettre en banque`, tone: "sky" }] : []),
    ...(dueSoon ? [{ k: "due", href: "/gestion/paiements", text: `${dueSoon} échéance(s) de paiement dépassée(s)`, tone: "amber" }] : []),
    ...(healthMissing ? [{ k: "h", href: "/gestion/adherents?f=sante", text: `${healthMissing} adhérent(s) sans certificat / attestation de santé`, tone: "amber" }] : []),
    ...soonDeadlines.map((d) => ({ k: `dl${d.id}`, href: "/gestion/secretariat", text: `${d.title} : ${d.dueDate < now ? "en retard" : `le ${longDate(d.dueDate)}`}`, tone: d.dueDate < now ? "rose" : "amber" })),
    ...(lateInvoices ? [{ k: "li", href: "/gestion/factures?f=impayees", text: `${lateInvoices} facture(s) en retard de paiement`, tone: "rose" }] : []),
    ...(draftInvoices ? [{ k: "di", href: "/gestion/factures?f=brouillons", text: `${draftInvoices} facture(s) mensuelle(s) à vérifier et émettre`, tone: "sky" }] : []),
    ...(debitsToPrepare ? [{ k: "pr", href: "/gestion/banque", text: `${debitsToPrepare} prélèvement(s) SEPA à préparer`, tone: "sky" }] : []),
    ...(lr && lr.threshold && lr.ratio >= 0.8 ? [{ k: "lr", href: "/gestion/factures", text: `Recettes lucratives : ${Math.round(lr.ratio * 100)} % du seuil de franchise`, tone: lr.ratio >= 1 ? "rose" : "amber" }] : []),
    ...(waiting ? [{ k: "w", href: "/gestion/groupes", text: `${waiting} personne(s) en liste d'attente`, tone: "sky" }] : []),
  ];
  const tones: Record<string, string> = { rose: "bg-rose-600", amber: "bg-amber-500", sky: "bg-slate-400" };
  alerts.sort((x, y) => ["rose", "amber", "sky"].indexOf(x.tone) - ["rose", "amber", "sky"].indexOf(y.tone)); // l'urgent d'abord
  const weekEvents = events.filter((e) => e.start >= weekFrom && e.start < weekTo);
  const nextSessions = sessions.filter((s) => s.end >= now && s.status !== "ANNULEE").slice(0, 4);
  const dayLabel = (k: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`)).replace(".", "");
  const dayNum = (k: string) => Number(k.slice(8));
  const stats: [string, string, string][] = [
    [String(members), members > 1 ? "adhérents validés" : "adhérent validé", "/gestion/adherents"],
    ...(admin ? [[String(pending), "adhésions à finaliser", "/gestion/adhesions"] as [string, string, string], [eur(paid?._sum.amount ?? 0), `encaissés en ${season?.label ?? "saison"}`, "/gestion/paiements"] as [string, string, string]] : []),
    [String(sessions.filter((s) => s.status !== "ANNULEE").length), "séances cette semaine", "/gestion/planning"],
  ];
  return (
    <div className="max-w-6xl space-y-8">
      {acces === "refuse" && <p className="rounded-lg border-l-4 border-amber-500 bg-white px-4 py-2 text-sm text-amber-900">Cette page est réservée au bureau.</p>}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm first-letter:uppercase text-slate-500">{longDate(now)}{season ? <>, saison {season.label}</> : null}</p>
          <h1 className="mt-1 text-3xl md:text-[2.4rem] md:leading-tight">Bonjour {me.name.split(" ")[0]}</h1>
        </div>
        {admin && <div className="flex items-center gap-2"><Link href="/gestion/adherents/nouveau" className="btn-primary"><Icon name="plus" className="h-4 w-4" />Nouvel adhérent</Link><Link href="/gestion/compta" className="btn-secondary hidden sm:inline-flex">Saisir une dépense</Link><Link href="/gestion/messages" className="btn-secondary hidden sm:inline-flex">Écrire une annonce</Link>
          {/* sur téléphone, les actions secondaires passent dans un menu pour laisser la semaine visible */}
          <details className="relative sm:hidden"><summary className="btn-secondary cursor-pointer" aria-label="Autres actions">Plus</summary><div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"><Link href="/gestion/compta" className="block rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50">Saisir une dépense</Link><Link href="/gestion/messages" className="block rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50">Écrire une annonce</Link></div></details></div>}
      </header>

      {alerts.length > 0 && (
        <section aria-labelledby="a-traiter" className="card overflow-hidden">
          <h2 id="a-traiter" className="border-b border-slate-200 px-5 py-3 text-lg">À traiter <span className="ml-1 font-sans text-sm font-normal text-slate-500">{alerts.length}</span></h2>
          <ul className="divide-y divide-slate-100">{alerts.map((x) => <li key={x.k}><Link href={x.href} className="flex items-center gap-3 px-5 py-3 text-[15px] hover:bg-slate-50">
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${tones[x.tone]}`} />
            <span className="flex-1">{x.text}</span>
            {x.tone === "rose" && <span className="badge bg-rose-50 text-rose-700">Urgent</span>}
            <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-400" /></Link></li>)}</ul>
        </section>
      )}

      <section aria-labelledby="semaine" className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3"><h2 id="semaine" className="text-lg">La semaine</h2><Link href="/gestion/planning" className="text-sm font-semibold text-link-600 hover:underline">Planning complet</Link></div>
        {(() => { const has = (k: string) => k === tp.key || sessions.some((s) => parisParts(s.start).key === k) || weekEvents.some((e) => parisParts(e.start).key === k); const shown = days.filter(has); const empty = days.filter((k) => !has(k)); return (<>
        {/* seuls les jours avec un cours (et aujourd'hui) prennent une colonne : plus de place pour les séances */}
        <ol className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))] sm:divide-x sm:divide-y-0" style={{ ["--n" as string]: shown.length }}>
          {shown.map((k) => {
            const list = sessions.filter((s) => parisParts(s.start).key === k);
            const ev = weekEvents.filter((e) => parisParts(e.start).key === k);
            const today = k === tp.key;
            const past = k < tp.key;
            return (
              <li key={k} data-today={today} className={`week-day flex-col gap-1.5 p-3 sm:flex sm:min-h-[7.5rem] ${past ? "hidden opacity-60" : "flex"}`}>
                <div className="flex items-baseline gap-1.5"><span className="week-date font-display text-xl font-semibold tabular-nums">{dayNum(k)}</span><span className="text-xs first-letter:uppercase text-slate-500 inline-block">{dayLabel(k)}{today ? ", aujourd'hui" : ""}</span></div>
                {ev.map((e) => <Link key={e.id} href={`/gestion/evenements/${e.id}`} className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100">{e.title}</Link>)}
                {list.map((s) => {
                  const cancelled = s.status === "ANNULEE";
                  const yes = s.rsvps.filter((r) => r.answer === "OUI").length;
                  return (
                    <Link key={s.id} href={cancelled ? "/gestion/planning" : `/pointage?s=${s.id}`} className={`group block rounded-md border-l-[3px] bg-slate-50 px-2 py-1 text-xs hover:bg-slate-100 ${cancelled ? "line-through opacity-60" : ""}`} style={{ borderLeftColor: s.group?.color }} title={cancelled ? "Séance annulée" : "Pointer cette séance"}>
                      <span className="font-semibold tabular-nums">{time(s.start)}</span> <span className="text-slate-700">{s.group?.name}</span>
                      {!cancelled && <span className="block text-slate-500">{s._count.attendances ? `${s._count.attendances} pointé(s)` : `${yes} oui / ${s.group?._count.enrollments ?? 0}`}</span>}
                    </Link>
                  );
                })}
                {!list.length && !ev.length && <span className="text-xs text-slate-500">Pas de cours aujourd&apos;hui</span>}
              </li>
            );
          })}
        </ol>
        {empty.length > 0 && <p className="border-t border-slate-200 px-5 py-2 text-xs text-slate-500">Sans cours : {empty.map((k) => dayLabel(k).toLowerCase()).join(", ")}.</p>}
        </>); })()}
      </section>

      <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {stats.map(([v, l, h]) => <li key={l}><Link href={h} className="group block border-l-2 border-slate-300 pl-3 hover:border-brand-600"><span className="block font-display text-2xl font-semibold tabular-nums">{v}</span><span className="block text-sm text-slate-600 group-hover:text-slate-900">{l}</span></Link></li>)}
      </ul>


      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Prochaines séances" actions={<Link href="/pointage" className="text-sm font-semibold text-link-600 hover:underline">Pointer</Link>}>
          <ul className="divide-y divide-slate-100">
            {nextSessions.map((s) => { const yes = s.rsvps.filter((r) => r.answer === "OUI").length, no = s.rsvps.filter((r) => r.answer === "NON").length; return (
              <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="h-8 w-1 rounded-full" style={{ background: s.group?.color }} />
                <div className="min-w-0 flex-1"><div className="font-semibold">{s.group?.name}</div><div className="text-xs first-letter:uppercase text-slate-500">{longDate(s.start)} à {time(s.start)}</div></div>
                <div className="text-right text-xs text-slate-600">{yes} viennent, {no} absents<div className="text-slate-400">{s.group?._count.enrollments} inscrits</div></div>
              </li>); })}
            {!nextSessions.length && <li className="py-4 text-sm text-slate-500">Plus de séance cette semaine. Le planning se remplit tout seul à partir des cours.</li>}
          </ul>
        </Card>
        <Card title="Événements à venir" actions={<Link href="/gestion/evenements" className="text-sm font-semibold text-link-600 hover:underline">Tous les événements</Link>}>
          <ul className="divide-y divide-slate-100">
            {events.map((e) => <li key={e.id}><Link href={`/gestion/evenements/${e.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:underline"><span className="flex-1 font-semibold">{e.title}</span><span className="text-xs first-letter:uppercase text-slate-500 inline-block">{longDate(e.start)}</span><span className="text-xs text-slate-600">{e._count.registrations} inscrit(s)</span></Link></li>)}
            {!events.length && <li className="py-4 text-sm text-slate-500">Aucun événement prévu. <Link href="/gestion/evenements" className="font-semibold text-link-600 hover:underline">Créer un événement</Link></li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
