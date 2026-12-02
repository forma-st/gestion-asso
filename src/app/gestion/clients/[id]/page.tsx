import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date, eur } from "@/lib/format";
import { MODES } from "@/lib/billing";
import { maskIban } from "@/lib/sepa";
import { Back, Card, PageHeader } from "@/components/ui";
import { ClientForm } from "../ClientForm";
import { MandateForm } from "@/components/MandateForm";
import { archiveClient } from "../../factures/actions";

export const metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const c = await db.client.findUnique({ where: { id }, include: { invoices: { orderBy: { createdAt: "desc" }, take: 50 }, contracts: { include: { group: true } }, mandates: { orderBy: { signedAt: "desc" } } } });
  if (!c) notFound();
  return (
    <div className="max-w-5xl space-y-5">
      <Back href="/gestion/clients">Clients</Back>
      <PageHeader title={c.name} subtitle={[c.city, c.siret ? `SIRET ${c.siret}` : c.siren ? `SIREN ${c.siren}` : null].filter(Boolean).join(" · ")}
        actions={<><Link href={`/gestion/facturation?client=${c.id}`} className="btn-secondary">Facturer un cours chaque mois</Link><form action={archiveClient.bind(null, c.id, !c.active)}><button data-confirm="Archiver ou réactiver ce client ?" className="btn-secondary">{c.active ? "Archiver" : "Réactiver"}</button></form></>} />
      <Card title="Fiche"><ClientForm c={c} /></Card>
      <Card title="Facturation mensuelle">
        {c.contracts.length ? <ul className="divide-y divide-slate-100 text-sm">{c.contracts.map((k) => <li key={k.id} className="flex items-center gap-2 py-1.5"><Link href={`/gestion/facturation/${k.id}`} className="flex-1 text-link-600 hover:underline">{k.label}</Link><span className="text-xs text-slate-500">{MODES[k.mode]} · {eur(k.unitPrice)}</span>{!k.active && <span className="text-xs text-slate-400">arrêté</span>}</li>)}</ul> : <p className="text-sm text-slate-500">Aucun cours facturé automatiquement à ce client.</p>}
      </Card>
      <Card title="Mandats de prélèvement SEPA">
        {c.mandates.length > 0 && <ul className="mb-3 text-sm">{c.mandates.map((m) => <li key={m.id}>{m.rum} · {m.debtorName} · {maskIban(m.iban)} · signé le {date(m.signedAt)} {m.status !== "ACTIF" && "· révoqué"}</li>)}</ul>}
        <MandateForm clientId={c.id} defaultName={c.name} />
      </Card>
      <Card title="Factures">
        <ul className="divide-y divide-slate-100 text-sm">{c.invoices.map((i) => <li key={i.id} className="flex items-center gap-3 py-1.5"><Link href={`/gestion/factures/${i.id}`} className="w-32 text-link-600 hover:underline">{i.number ?? "brouillon"}</Link><span className="flex-1">{i.label}</span><span className="text-xs text-slate-500">{date(i.issueDate ?? i.createdAt)}</span><span className="tabular-nums">{eur(i.total)}</span><span className="w-16 text-xs">{i.status === "PAYEE" ? "payée" : i.status === "EMISE" ? "à payer" : i.status.toLowerCase()}</span></li>)}</ul>
        {!c.invoices.length && <p className="text-sm text-slate-500">Aucune facture.</p>}
      </Card>
    </div>
  );
}
