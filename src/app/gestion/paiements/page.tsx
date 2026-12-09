import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { date, eur, PAYMENT_METHODS } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { depositPayments, markPaid } from "../adhesions/actions";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Paiements" };

export default async function Payments() {
  await requireAdmin();
  const season = await currentSeason();
  const inc = { membership: { include: { member: true } }, registration: { include: { event: true } }, member: true } as const;
  const [toDeposit, upcoming, recent, bySeason] = await Promise.all([
    db.payment.findMany({ where: { method: { in: ["CHEQUE", "ESPECES", "CHEQUES_VACANCES"] }, depositedAt: null, OR: [{ paidAt: { not: null } }, { dueDate: { lte: new Date(Date.now() + 7 * 864e5) } }, { dueDate: null }] }, include: inc, orderBy: [{ method: "asc" }, { dueDate: "asc" }] }),
    db.payment.findMany({ where: { paidAt: null, dueDate: { gt: new Date(Date.now() + 7 * 864e5) } }, include: inc, orderBy: { dueDate: "asc" }, take: 100 }),
    db.payment.findMany({ where: { paidAt: { not: null } }, include: inc, orderBy: { paidAt: "desc" }, take: 40 }),
    season ? db.payment.groupBy({ by: ["method"], where: { paidAt: { not: null }, membership: { seasonId: season.id } }, _sum: { amount: true }, _count: true }) : [],
  ]);
  const passSport = await db.payment.findMany({ where: { method: "PASS_SPORT", depositedAt: null }, include: inc });
  const who = (p: (typeof recent)[number]) => p.membership ? `${p.membership.member.lastName} ${p.membership.member.firstName}` : p.registration ? `${p.registration.name} (${p.registration.event.title})` : p.member ? `${p.member.lastName} ${p.member.firstName}` : p.label || "—";
  const link = (p: (typeof recent)[number]) => p.membership ? `/gestion/adherents/${p.membership.memberId}` : p.registration ? `/gestion/evenements/${p.registration.eventId}` : p.giftCardId ? `/gestion/bons-cadeaux/${p.giftCardId}` : "#";
  const cash = toDeposit.filter((p) => p.method !== "PASS_SPORT");
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title="Paiements" subtitle="Remises en banque, échéances, Pass'Sport, encaissements." actions={<Link href="/gestion/compta" className="btn-secondary">Comptabilité</Link>} />
      {season && bySeason.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-4">{bySeason.map((b) => <div key={b.method} className="card p-4"><div className="text-xs text-slate-500">{PAYMENT_METHODS[b.method]}</div><div className="text-xl font-semibold">{eur(b._sum.amount)}</div><div className="text-xs text-slate-500">{b._count} règlement(s) · {season.label}</div></div>)}</div>
      )}

      <Card title={`Bordereau de remise en banque (${cash.length})`} actions={<PrintButton />}>
        {cash.length ? (
          <ActionForm action={depositPayments} submit="Marquer les règlements cochés comme remis en banque">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th className="w-8 py-1 print:hidden"></th><th>Moyen</th><th>Tireur / adhérent</th><th>N° / banque</th><th>À encaisser</th><th className="text-right">Montant</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {cash.map((p) => (
                  <tr key={p.id}><td className="py-1.5 print:hidden"><input type="checkbox" name="pid" value={p.id} defaultChecked={!p.dueDate || p.dueDate <= new Date()} /></td><td>{PAYMENT_METHODS[p.method]}</td><td><Link href={link(p)} className="hover:underline">{who(p)}</Link></td><td>{p.reference ?? ""}</td><td className="text-xs">{p.dueDate ? date(p.dueDate) : "dès que possible"}</td><td className="text-right tabular-nums">{eur(p.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr className="font-semibold"><td colSpan={5} className="py-2 text-right">Total chèques {eur(cash.filter((p) => p.method === "CHEQUE").reduce((a, p) => a + p.amount, 0))} · espèces {eur(cash.filter((p) => p.method === "ESPECES").reduce((a, p) => a + p.amount, 0))} · ANCV {eur(cash.filter((p) => p.method === "CHEQUES_VACANCES").reduce((a, p) => a + p.amount, 0))}</td><td></td></tr></tfoot>
            </table>
          </ActionForm>
        ) : <p className="text-sm text-slate-500">Rien à remettre en banque.</p>}
      </Card>

      <Card title={`Pass'Sport à réclamer (${passSport.length})`}>
        {passSport.length ? <>
          <p className="mb-2 text-sm text-slate-600">À déclarer sur <a href="https://lecompteasso.associations.gouv.fr" target="_blank" className="text-link-600 underline">Le Compte Asso</a> (rubrique Pass&apos;Sport) avec le code de chaque jeune ; marquez « reçu » à réception du remboursement.</p>
          <ul className="divide-y divide-slate-100 text-sm">{passSport.map((p) => <li key={p.id} className="flex items-center gap-3 py-1.5"><span className="flex-1">{who(p)}</span><code className="text-xs">{p.reference ?? "code manquant"}</code><span className="tabular-nums">{eur(p.amount)}</span>{p.paidAt ? <span className="text-xs text-emerald-700">remboursé</span> : <form action={markPaid.bind(null, p.id)}><button className="text-xs text-link-600 hover:underline">remboursé ✓</button></form>}</li>)}</ul>
        </> : <p className="text-sm text-slate-500">Aucun Pass&apos;Sport en cours.</p>}
      </Card>

      <Card title="Échéances à venir">
        {upcoming.length ? <ul className="divide-y divide-slate-100 text-sm">{upcoming.map((p) => <li key={p.id} className="flex items-center gap-3 py-1.5"><span className="w-28 text-xs text-slate-500">{date(p.dueDate)}</span><Link href={link(p)} className="flex-1 hover:underline">{who(p)}</Link><span className="text-xs">{PAYMENT_METHODS[p.method]} {p.reference ?? ""}</span><span className="tabular-nums">{eur(p.amount)}</span></li>)}</ul> : <p className="text-sm text-slate-500">Aucune échéance.</p>}
      </Card>

      <Card title="Derniers encaissements">
        <ul className="divide-y divide-slate-100 text-sm">{recent.map((p) => <li key={p.id} className="flex items-center gap-3 py-1.5"><span className="w-28 text-xs text-slate-500">{date(p.paidAt)}</span><Link href={link(p)} className="flex-1 hover:underline">{who(p)}</Link><span className="text-xs text-slate-500">{PAYMENT_METHODS[p.method]}</span><span className="tabular-nums">{eur(p.amount)}</span><a href={`/api/attestation/${p.id}`} target="_blank" className="text-xs text-link-600 hover:underline">attestation</a></li>)}</ul>
      </Card>
    </div>
  );
}
