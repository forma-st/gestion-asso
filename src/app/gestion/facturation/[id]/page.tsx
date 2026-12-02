import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { eur } from "@/lib/format";
import { contractLines, monthLabel, periodOf, previousPeriod } from "@/lib/billing";
import { Back, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { ContractFields } from "../ContractFields";
import { billNow, deleteContract, saveContract, toggleContract } from "../actions";

export const metadata = { title: "Contrat de facturation" };

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const c = await db.billingContract.findUnique({ where: { id }, include: { client: true, member: true, group: true, invoices: { orderBy: { period: "desc" } } } });
  if (!c) notFound();
  const [clients, members, groups] = await Promise.all([
    db.client.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.member.findMany({ where: { archived: false }, orderBy: [{ lastName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
    db.group.findMany({ where: { active: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { id: true, name: true } }),
  ]);
  const cur = periodOf(new Date()), prev = previousPeriod();
  const [pPrev, pCur] = await Promise.all([contractLines(c, prev), contractLines(c, cur)]);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  const mandate = c.paymentMethod === "PRELEVEMENT" ? await db.sepaMandate.findFirst({ where: { status: "ACTIF", ...(c.memberId ? { memberId: c.memberId } : { clientId: c.clientId }) } }) : null;
  return (
    <div className="max-w-4xl space-y-5">
      <Back href="/gestion/facturation">Facturation mensuelle</Back>
      <PageHeader title={c.label} subtitle={<>{c.client ? <Link href={`/gestion/clients/${c.client.id}`} className="text-link-600 hover:underline">{c.client.name}</Link> : c.member ? <Link href={`/gestion/adherents/${c.member.id}`} className="text-link-600 hover:underline">{c.member.firstName} {c.member.lastName}</Link> : null}{c.group ? ` · ${c.group.name}` : ""}{c.active ? "" : " · arrêté"}</>}
        actions={<><form action={toggleContract.bind(null, c.id)}><button data-confirm="Arrêter ou reprendre la facturation automatique de ce contrat ?" className="btn-secondary">{c.active ? "Arrêter" : "Réactiver"}</button></form><form action={deleteContract.bind(null, c.id)}><button data-confirm="Supprimer ce contrat de facturation ? S'il a déjà des factures, il sera seulement arrêté." className="text-sm text-slate-500 hover:text-rose-600">Supprimer</button></form></>} />
      {c.paymentMethod === "PRELEVEMENT" && !mandate && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Prélèvement choisi mais aucun mandat SEPA actif : enregistrez-le sur la fiche {c.member ? "de l'adhérent" : "du client"}.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {[[prev, pPrev], [cur, pCur]].map(([p, x]) => { const v = x as typeof pPrev; return <div key={p as string} className="card p-4"><div className="text-xs first-letter:uppercase text-slate-500">{monthLabel(p as string)}{p === cur ? " (en cours)" : ""}</div><div className="text-xl font-semibold">{eur(v.total)}</div><div className="text-xs text-slate-500">{v.lines.map((l) => `${l.quantity} × ${eur(l.unitPrice)}`).join(" + ") || "rien à facturer"}</div>{v.notes.map((n) => <div key={n} className="text-xs text-amber-700">{n}</div>)}</div>; })}
      </div>
      <Card title="Facturer un mois maintenant"><ActionForm action={billNow.bind(null, c.id)} submit="Créer la facture" small className="flex flex-wrap items-center gap-2"><select name="period" defaultValue={prev} className="input max-w-xs">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></ActionForm></Card>
      <Card title="Factures du contrat">{c.invoices.length ? <ul className="divide-y divide-slate-100 text-sm">{c.invoices.map((i) => <li key={i.id} className="flex gap-3 py-1.5"><span className="w-32 first-letter:uppercase text-slate-500 inline-block">{i.period ? monthLabel(i.period) : ""}</span><Link href={`/gestion/factures/${i.id}`} className="w-32 text-link-600 hover:underline">{i.number ?? "brouillon"}</Link><span className="flex-1 tabular-nums">{eur(i.total)}</span><span className="text-xs">{i.status === "PAYEE" ? "payée" : i.status === "EMISE" ? "à payer" : i.status.toLowerCase()}</span></li>)}</ul> : <p className="text-sm text-slate-500">Aucune facture pour l&apos;instant.</p>}</Card>
      <Card title="Paramètres"><ActionForm action={saveContract.bind(null, c.id)} submit="Enregistrer"><ContractFields c={c} clients={clients} members={members.map((m) => ({ id: m.id, name: `${m.lastName} ${m.firstName}` }))} groups={groups} /></ActionForm></Card>
    </div>
  );
}
