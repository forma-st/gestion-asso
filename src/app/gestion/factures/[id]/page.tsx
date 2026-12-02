import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date, dateTime, eur, PAYMENT_METHODS } from "@/lib/format";
import { einvoiceChecks } from "@/lib/facturx";
import { Back, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { InvoiceFields } from "../InvoiceFields";
import { creditNote, deleteDraft, emailInvoice, issueInvoice, markInvoicePaid, quoteToInvoice, saveInvoice, setQuoteStatus, setTransmission } from "../actions";

export const metadata = { title: "Document" };
const KIND: Record<string, string> = { DEVIS: "Devis", FACTURE: "Facture", AVOIR: "Avoir" };
const TRANS: Record<string, string> = { AUCUNE: "Non transmise", EMAIL: "Envoyée par e-mail (PDF Factur-X)", CHORUS: "Déposée sur Chorus Pro", PA: "Transmise à la plateforme agréée" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id }, include: { contract: true, payments: { include: { batch: true } } } });
  if (!inv) notFound();
  const [a, clients] = await Promise.all([getAsso(), db.client.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const draft = inv.status === "BROUILLON";
  const checks = inv.kind !== "DEVIS" ? einvoiceChecks(inv, a) : [];
  const issued = !!inv.number && inv.kind !== "DEVIS";
  return (
    <div className="max-w-4xl space-y-5">
      <Back href="/gestion/factures">Devis et factures</Back>
      <PageHeader title={`${KIND[inv.kind]} ${inv.number ?? "(brouillon)"}`} subtitle={<>{inv.clientName} · {eur(inv.total)}{inv.issueDate ? ` · émis le ${date(inv.issueDate)}` : ""}{inv.paidAt ? ` · payé le ${date(inv.paidAt)}` : ""}{inv.contract && <> · <Link href={`/gestion/facturation/${inv.contract.id}`} className="text-link-600 hover:underline">{inv.contract.label}</Link></>}</>}
        actions={<><a href={`/api/facture/${inv.id}`} target="_blank" className="btn-secondary">PDF</a>{issued && <a href={`/api/facture/${inv.id}/xml`} className="btn-secondary" title="Facture électronique structurée (CII, profil EN 16931)">XML Factur-X</a>}</>} />
      <div className="flex flex-wrap gap-2">
        {draft && <form action={issueInvoice.bind(null, inv.id)}><button data-confirm="Émettre la facture ? Elle reçoit son numéro définitif et ne pourra plus être modifiée (seulement annulée par un avoir). Enregistrez d'abord vos modifications." className="btn-primary">Émettre (numéro définitif)</button></form>}
        {inv.kind === "DEVIS" && inv.status === "EMISE" && <><form action={setQuoteStatus.bind(null, inv.id, "ACCEPTE")}><button className="btn-secondary">✓ Accepté</button></form><form action={setQuoteStatus.bind(null, inv.id, "REFUSE")}><button className="btn-secondary">✕ Refusé</button></form></>}
        {inv.kind === "DEVIS" && inv.status !== "BROUILLON" && <form action={quoteToInvoice.bind(null, inv.id)}><button className="btn-secondary">Créer la facture</button></form>}
        {!draft && inv.clientEmail && <ActionForm action={emailInvoice.bind(null, inv.id)} submit={inv.transmission === "EMAIL" ? "Renvoyer par e-mail" : "Envoyer par e-mail"} small className="flex items-center gap-2"><></></ActionForm>}
        {inv.kind === "FACTURE" && ["EMISE", "PAYEE"].includes(inv.status) && <form action={creditNote.bind(null, inv.id)}><button data-confirm="Annuler cette facture par un avoir ? La facture passera « annulée »." className="btn-secondary">Annuler par un avoir</button></form>}
        {draft && <form action={deleteDraft.bind(null, inv.id)}><button data-confirm="Supprimer ce brouillon ?" className="text-sm text-rose-600 hover:underline">Supprimer le brouillon</button></form>}
      </div>
      {checks.length > 0 && <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><b>Facture électronique : à compléter</b><ul className="mt-1 list-disc pl-5">{checks.map((c) => <li key={c}>{c}</li>)}</ul></div>}
      {inv.kind === "FACTURE" && inv.status === "EMISE" && inv.paymentMethod !== "PRELEVEMENT" && (
        <Card title="Enregistrer le règlement"><ActionForm action={markInvoicePaid.bind(null, inv.id)} submit="Enregistrer le paiement" className="grid items-end gap-2 sm:grid-cols-4"><label><span className="label">Payée le</span><input name="paidAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label><label><span className="label">Moyen</span><select name="method" className="input">{["VIREMENT", "CHEQUE", "ESPECES", "CB"].map((k) => <option key={k} value={k}>{PAYMENT_METHODS[k]}</option>)}</select></label><label><span className="label">Compte de recette</span><select name="category" defaultValue={inv.contract?.category ?? "706"} className="input"><option value="706">706 Prestations</option><option value="756">756 Cotisations</option><option value="707">707 Ventes</option><option value="74">74 Subvention</option><option value="758">758 Autres</option></select></label></ActionForm>
          <p className="mt-2 text-xs text-slate-500">Astuce : à l&apos;import du relevé bancaire (ou par la synchronisation Qonto), un virement qui mentionne « {inv.number} » solde la facture tout seul.</p></Card>
      )}
      {inv.payments.length > 0 && (
        <Card title="Prélèvement SEPA"><ul className="text-sm">{inv.payments.map((p) => <li key={p.id}>{eur(p.amount)} · {p.paidAt ? <span className="text-emerald-700">prélevé le {date(p.paidAt)}</span> : p.rejectedAt ? <span className="text-rose-600">rejeté ({p.rejectReason})</span> : p.batch ? `dans la remise du ${date(p.batch.executionDate)}` : p.mandateId ? `à prélever (échéance ${date(p.dueDate)})` : <span className="text-amber-700">pas de mandat SEPA actif : enregistrez-le sur la fiche</span>}</li>)}</ul><Link href="/gestion/banque" className="mt-2 inline-block text-sm text-link-600">Banque et prélèvements</Link></Card>
      )}
      {issued && (
        <Card title="Transmission">
          <p className="text-sm">{TRANS[inv.transmission]}{inv.transmittedAt ? ` · ${dateTime(inv.transmittedAt)}` : ""}{inv.transmissionRef ? ` · réf. ${inv.transmissionRef}` : ""}{inv.remindedAt ? ` · relancée le ${date(inv.remindedAt)}` : ""}</p>
          {inv.clientKind === "PUBLIC" && (
            <div className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
              <b>Collectivité : dépôt obligatoire sur Chorus Pro</b>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5"><li>Téléchargez le <a href={`/api/facture/${inv.id}`} target="_blank" className="underline">PDF</a> (ou le <a href={`/api/facture/${inv.id}/xml`} className="underline">XML</a>).</li><li>Sur <a href="https://portail.chorus-pro.gouv.fr" target="_blank" className="underline">portail.chorus-pro.gouv.fr</a> : Factures émises › Déposer une facture.</li><li>Destinataire : SIRET <b>{inv.clientSiret ?? "?"}</b>{inv.serviceCode ? <>, code service <b>{inv.serviceCode}</b></> : ""}{inv.engagementNumber ? <>, n° d&apos;engagement <b>{inv.engagementNumber}</b></> : ""}.</li><li>Notez ci-dessous le n° de flux attribué.</li></ol>
            </div>
          )}
          <ActionForm action={setTransmission.bind(null, inv.id)} submit="Enregistrer" small className="mt-3 grid items-end gap-2 sm:grid-cols-3"><select name="transmission" defaultValue={inv.transmission} className="input">{Object.entries(TRANS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><input name="ref" defaultValue={inv.transmissionRef ?? ""} placeholder="N° de flux / de dépôt" className="input" /></ActionForm>
          {a.einvoicePlatform && <p className="mt-2 text-xs text-slate-500">Plateforme agréée de l&apos;association : {a.einvoicePlatform}. Déposez-y le XML Factur-X.</p>}
        </Card>
      )}
      {draft ? <Card><ActionForm action={saveInvoice.bind(null, inv.id)} submit="Enregistrer"><InvoiceFields inv={inv} clients={clients} /></ActionForm></Card> : <iframe src={`/api/facture/${inv.id}`} className="h-[80vh] w-full rounded-2xl ring-1 ring-slate-200" title="Aperçu" />}
    </div>
  );
}
