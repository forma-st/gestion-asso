import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date, eur } from "@/lib/format";
import { contractLines, MODES, monthLabel, previousPeriod } from "@/lib/billing";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { ContractFields } from "./ContractFields";
import { billNow, saveContract } from "./actions";

export const metadata = { title: "Facturation mensuelle" };

export default async function Billing({ searchParams }: { searchParams: Promise<{ client?: string; member?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const period = previousPeriod();
  const [contracts, clients, members, groups, recent, billed] = await Promise.all([
    db.billingContract.findMany({ orderBy: [{ active: "desc" }, { label: "asc" }], include: { client: true, member: true, group: true } }),
    db.client.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.member.findMany({ where: { archived: false }, orderBy: [{ lastName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
    db.group.findMany({ where: { active: true, season: { end: { gte: new Date() } } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { id: true, name: true } }),
    db.invoice.findMany({ where: { contractId: { not: null } }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.invoice.findMany({ where: { period, contractId: { not: null }, status: { not: "ANNULEE" } }, select: { contractId: true } }),
  ]);
  const preview = await Promise.all(contracts.filter((c) => c.active).map(async (c) => ({ c, ...(await contractLines(c, period)), done: billed.some((i) => i.contractId === c.id) })));
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Facturation mensuelle" subtitle="Un cours régulier facturé chaque mois, automatiquement : au client qui l'accueille (mairie, centre social, entreprise) ou à l'adhérent qui paie au mois. Les séances annulées ne sont pas facturées." actions={<Link href="/gestion/factures" className="btn-secondary">Factures</Link>} />
      <Card title={`Aperçu : ${monthLabel(period)}`} actions={<ActionForm action={billNow.bind(null, null)} submit="Facturer tous les contrats" small className="flex items-center gap-2"><select name="period" defaultValue={period} className="input py-1">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></ActionForm>}>
        {preview.length ? <ul className="divide-y divide-slate-100 text-sm">{preview.map(({ c, lines, total, notes, done }) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2"><Link href={`/gestion/facturation/${c.id}`} className="font-medium text-link-600 hover:underline">{c.label}</Link><span className="text-xs text-slate-500">{c.client?.name ?? (c.member ? `${c.member.firstName} ${c.member.lastName}` : "")} · {MODES[c.mode]}</span>
            <span className="ml-auto text-xs text-slate-500">{lines.map((l) => `${l.quantity} × ${eur(l.unitPrice)}`).join(" + ") || notes[0] || "rien à facturer"}</span><b className="w-24 text-right tabular-nums">{eur(total)}</b>{done ? <Badge className="bg-emerald-100 text-emerald-700">facturé</Badge> : <Badge className="bg-slate-100 text-slate-600">le {c.billingDay}</Badge>}</li>))}</ul>
          : <p className="text-sm text-slate-500">Aucun contrat actif. Créez-en un ci-dessous.</p>}
        <p className="mt-3 text-xs text-slate-500">Chaque jour à 7 h, le mois écoulé est facturé pour les contrats dont le jour de facturation est arrivé. Une seule facture par contrat et par mois.</p>
      </Card>
      <Card title={`Contrats (${contracts.length})`}>
        <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">{contracts.map((c) => <tr key={c.id} className={c.active ? "" : "opacity-50"}><td className="py-2"><Link href={`/gestion/facturation/${c.id}`} className="font-medium text-link-600 hover:underline">{c.label}</Link><div className="text-xs text-slate-500">{c.client?.name ?? (c.member ? `${c.member.firstName} ${c.member.lastName} (adhérent)` : "")}{c.group ? ` · ${c.group.name}` : ""}</div></td><td className="text-xs">{MODES[c.mode]} · {eur(c.unitPrice)}</td><td className="text-xs">{c.paymentMethod === "PRELEVEMENT" ? "prélèvement" : c.paymentMethod.toLowerCase()}</td><td className="text-xs text-slate-500">depuis le {date(c.startDate)}{c.endDate ? ` jusqu'au ${date(c.endDate)}` : ""}</td><td className="text-right text-xs">{c.autoIssue ? "auto" : "brouillon"}{c.autoSend ? " + e-mail" : ""}</td></tr>)}</tbody></table>
        {!contracts.length && <p className="text-sm text-slate-500">Aucun contrat.</p>}
      </Card>
      <details className="card" open={!contracts.length || !!sp.client || !!sp.member}><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau contrat de facturation mensuelle</summary>
        <div className="border-t border-slate-100 p-5">{clients.length || members.length ? <ActionForm action={saveContract.bind(null, null)} submit="Créer le contrat"><ContractFields clients={clients} members={members.map((m) => ({ id: m.id, name: `${m.lastName} ${m.firstName}` }))} groups={groups} payer={sp.client ? `C:${sp.client}` : sp.member ? `M:${sp.member}` : undefined} /></ActionForm> : <p className="text-sm">Créez d&apos;abord un <Link href="/gestion/clients" className="text-link-600 underline">client</Link>.</p>}</div>
      </details>
      {recent.length > 0 && <Card title="Dernières factures mensuelles"><ul className="divide-y divide-slate-100 text-sm">{recent.map((i) => <li key={i.id} className="flex gap-3 py-1.5"><Link href={`/gestion/factures/${i.id}`} className="w-32 text-link-600 hover:underline">{i.number ?? "brouillon"}</Link><span className="flex-1">{i.label}</span><span className="tabular-nums">{eur(i.total)}</span><span className="w-16 text-xs">{i.status === "PAYEE" ? "payée" : i.status === "EMISE" ? "à payer" : i.status.toLowerCase()}</span></li>)}</ul></Card>}
    </div>
  );
}
