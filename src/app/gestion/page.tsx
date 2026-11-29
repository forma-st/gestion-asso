import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { eur, longDate, time } from "@/lib/format";
import { Card } from "@/components/ui";
import { lucrativeRevenue } from "@/lib/invoices";

export const metadata = { title: "Tableau de bord" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ acces?: string }> }) {
  const me = await requireStaff();
  const { acces } = await searchParams;
  const admin = me.role === "ADMIN";
  const [a, season] = await Promise.all([getAsso(), currentSeason()]);
  const now = new Date(), in60 = new Date(Date.now() + 60 * 864e5);
  const mine = me.role === "INTERVENANT" ? { group: { intervenantId: me.id } } : {};
  const [sessions, members, pending, paid, toDeposit, dueSoon, agreements, docs, healthMissing, events, waiting] = await Promise.all([
    db.session.findMany({ where: { start: { gte: new Date(now.getTime() - 2 * 3600e3), lte: new Date(now.getTime() + 7 * 864e5) }, groupId: { not: null }, ...mine }, orderBy: { start: "asc" }, take: 8, include: { group: { include: { _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } } } }, rsvps: { select: { answer: true } }, _count: { select: { attendances: true } } } }),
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
  const [lateInvoices, debitsToPrepare, draftInvoices, lr] = admin ? await Promise.all([
    db.invoice.count({ where: { kind: "FACTURE", status: "EMISE", dueDate: { lt: now } } }),
    db.payment.count({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, rejectedAt: null, dueDate: { lte: new Date(+now + 14 * 864e5) } } }),
    db.invoice.count({ where: { status: "BROUILLON", contractId: { not: null } } }),
    lucrativeRevenue(),
  ]) : [0, 0, 0, null];
  // agreements expirées depuis longtemps mais remplacées par une plus récente : on ne garde que la dernière par installation
  const lastAg = agreements.filter((g) => !agreements.some((o) => o.facilityId === g.facilityId && o.startDate > g.startDate));
  const alerts = [
    ...lastAg.map((g) => ({ k: `ag${g.id}`, href: `/gestion/installations/${g.facilityId}`, text: `Convention « ${g.facility.name} » : ${g.endDate! < now ? "expirée" : "expire"} le ${longDate(g.endDate!)}`, tone: g.endDate! < now ? "rose" : "amber" })),
    ...docs.map((d) => ({ k: `d${d.id}`, href: "/gestion/documents", text: `${d.title} : ${d.expiresAt! < now ? "expiré" : "échéance"} le ${longDate(d.expiresAt!)}`, tone: "amber" })),
    ...(toDeposit ? [{ k: "dep", href: "/gestion/paiements", text: `${toDeposit} chèque(s) / espèces à remettre en banque`, tone: "sky" }] : []),
    ...(dueSoon ? [{ k: "due", href: "/gestion/paiements", text: `${dueSoon} échéance(s) de paiement dépassée(s)`, tone: "amber" }] : []),
    ...(healthMissing ? [{ k: "h", href: "/gestion/adherents?f=sante", text: `${healthMissing} adhérent(s) sans certificat / attestation de santé`, tone: "amber" }] : []),
    ...(lateInvoices ? [{ k: "li", href: "/gestion/factures?f=impayees", text: `${lateInvoices} facture(s) en retard de paiement`, tone: "rose" }] : []),
    ...(draftInvoices ? [{ k: "di", href: "/gestion/factures?f=brouillons", text: `${draftInvoices} facture(s) mensuelle(s) à vérifier et émettre`, tone: "sky" }] : []),
    ...(debitsToPrepare ? [{ k: "pr", href: "/gestion/banque", text: `${debitsToPrepare} prélèvement(s) SEPA à préparer`, tone: "sky" }] : []),
    ...(lr && lr.threshold && lr.ratio >= 0.8 ? [{ k: "lr", href: "/gestion/factures", text: `Recettes lucratives : ${Math.round(lr.ratio * 100)} % du seuil de franchise`, tone: lr.ratio >= 1 ? "rose" : "amber" }] : []),
    ...(waiting ? [{ k: "w", href: "/gestion/groupes", text: `${waiting} personne(s) en liste d'attente`, tone: "sky" }] : []),
  ];
  const tones: Record<string, string> = { rose: "bg-rose-50 text-rose-800", amber: "bg-amber-50 text-amber-900", sky: "bg-sky-50 text-sky-900" };
  return (
    <div className="max-w-6xl space-y-6">
      {acces === "refuse" && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Cette page est réservée au bureau.</p>}
      <div className="tile-navy rounded-3xl p-6 text-[#fff]">
        <div className="text-sm opacity-80">{longDate(now)}</div>
        <h1 className="mt-1 text-2xl font-semibold">Bonjour {me.name.split(" ")[0]} 👋</h1>
        <p className="mt-1 text-sm opacity-80">{a.name}{season ? ` · saison ${season.label}` : ""}</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link href="/gestion/adherents" className="tile-glow rounded-2xl p-3"><div className="text-2xl font-semibold">{members}</div><div className="text-xs opacity-80">adhérents validés</div></Link>
          {admin && <Link href="/gestion/adhesions" className="tile-glow rounded-2xl p-3"><div className="text-2xl font-semibold">{pending}</div><div className="text-xs opacity-80">adhésions à finaliser</div></Link>}
          {admin && <Link href="/gestion/paiements" className="tile-glow rounded-2xl p-3"><div className="text-2xl font-semibold">{eur(paid?._sum.amount ?? 0)}</div><div className="text-xs opacity-80">encaissé cette saison</div></Link>}
          <Link href="/pointage" className="tile-glow rounded-2xl p-3"><div className="text-2xl">✅</div><div className="text-xs opacity-80">pointer une séance</div></Link>
        </div>
        {admin && <div className="mt-4 flex flex-wrap gap-2 text-sm"><Link href="/gestion/adherents/nouveau" className="rounded-full bg-[rgba(255,255,255,.15)] px-3 py-1 hover:bg-[rgba(255,255,255,.25)]">+ Adhérent</Link><Link href="/gestion/evenements" className="rounded-full bg-[rgba(255,255,255,.15)] px-3 py-1 hover:bg-[rgba(255,255,255,.25)]">+ Événement</Link><Link href="/gestion/compta" className="rounded-full bg-[rgba(255,255,255,.15)] px-3 py-1 hover:bg-[rgba(255,255,255,.25)]">+ Dépense</Link><Link href="/gestion/messages" className="rounded-full bg-[rgba(255,255,255,.15)] px-3 py-1 hover:bg-[rgba(255,255,255,.25)]">✉️ Annonce</Link></div>}
      </div>

      {alerts.length > 0 && <ul className="space-y-2">{alerts.map((x) => <li key={x.k}><Link href={x.href} className={`block rounded-xl px-4 py-2 text-sm ${tones[x.tone]}`}>⚠️ {x.text} →</Link></li>)}</ul>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="🧘 Prochaines séances" actions={<Link href="/gestion/planning" className="text-sm text-link-600">Planning →</Link>}>
          <ul className="divide-y divide-slate-100">
            {sessions.map((s) => { const yes = s.rsvps.filter((r) => r.answer === "OUI").length, no = s.rsvps.filter((r) => r.answer === "NON").length; return (
              <li key={s.id} className={`flex items-center gap-3 py-2 text-sm ${s.status === "ANNULEE" ? "opacity-50" : ""}`}>
                <span className="h-8 w-1.5 rounded-full" style={{ background: s.group?.color }} />
                <div className="min-w-0 flex-1"><div className="font-medium">{s.group?.name}{s.status === "ANNULEE" && " (annulée)"}</div><div className="text-xs capitalize text-slate-500">{longDate(s.start)} · {time(s.start)}</div></div>
                <div className="text-right text-xs"><span className="text-emerald-700">{yes} oui</span> · <span className="text-rose-600">{no} non</span><div className="text-slate-400">sur {s.group?._count.enrollments}</div></div>
                {s.status !== "ANNULEE" && <Link href={`/pointage?s=${s.id}`} className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">{s._count.attendances ? "Pointé ✓" : "Pointer"}</Link>}
              </li>); })}
            {!sessions.length && <li className="py-4 text-center text-sm text-slate-500">Aucune séance dans les 7 prochains jours.</li>}
          </ul>
        </Card>
        <Card title="🎉 Événements à venir" actions={<Link href="/gestion/evenements" className="text-sm text-link-600">Tous →</Link>}>
          <ul className="divide-y divide-slate-100">
            {events.map((e) => <li key={e.id}><Link href={`/gestion/evenements/${e.id}`} className="flex items-center gap-3 py-2 text-sm hover:underline"><span className="flex-1 font-medium">{e.title}</span><span className="text-xs capitalize text-slate-500">{longDate(e.start)}</span><span className="text-xs">{e._count.registrations} inscrit(s)</span></Link></li>)}
            {!events.length && <li className="py-4 text-center text-sm text-slate-500">Aucun événement prévu.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
