import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date, dateTime, eur } from "@/lib/format";
import { CATEGORIES } from "@/lib/ledger";
import { pendingDebits, qontoConfigured } from "@/lib/bank";
import { ibanOk, icsOk, maskIban } from "@/lib/sepa";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addTransfer, cancelBatch, deleteTransfer, markBatchExecuted, prepareDebits, prepareTransfers, rejectPayment, retryPayment, revokeMandate, syncQonto } from "./actions";

export const metadata = { title: "Banque" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Jour ouvré bancaire (hors week-end) au moins n jours plus tard. */
const businessDay = (n: number) => { const d = new Date(Date.now() + n * 864e5); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return d; };

export default async function Bank() {
  await requireAdmin();
  const a = await getAsso();
  const prenotif = Number(a.sepaPrenotifDays) || 14;
  const [debits, batches, mandates, transfers, staff, rejected, lastSync] = await Promise.all([
    pendingDebits(new Date(Date.now() + 45 * 864e5)),
    db.bankBatch.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { payments: { include: { member: true, membership: { include: { member: true } }, invoice: true } }, transfers: true } }),
    db.sepaMandate.findMany({ where: { status: "ACTIF" }, include: { member: true, client: true }, orderBy: { createdAt: "desc" } }),
    db.bankTransfer.findMany({ where: { status: "A_PAYER" }, orderBy: { createdAt: "asc" } }),
    db.user.findMany({ where: { role: { in: ["INTERVENANT", "ADMIN"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, iban: true } }),
    db.payment.findMany({ where: { rejectedAt: { not: null }, paidAt: null }, include: { member: true, membership: { include: { member: true } }, invoice: true } }),
    db.setting.findUnique({ where: { key: "bank.qonto.lastSync" } }),
  ]);
  const who = (p: { member: { firstName: string; lastName: string } | null; membership: { member: { firstName: string; lastName: string } } | null; invoice: { clientName: string } | null }) => p.invoice?.clientName ?? (p.member ? `${p.member.firstName} ${p.member.lastName}` : p.membership ? `${p.membership.member.firstName} ${p.membership.member.lastName}` : "—");
  const ready = icsOk(a.sepaIcs) && ibanOk(a.iban);
  const withMandate = await Promise.all(debits.map(async (p) => ({ p, ok: !!p.mandate || !!(await db.sepaMandate.findFirst({ where: { status: "ACTIF", OR: [...(p.memberId ?? p.membership?.memberId ?? p.invoice?.memberId ? [{ memberId: (p.memberId ?? p.membership?.memberId ?? p.invoice?.memberId)! }] : []), ...(p.invoice?.clientId ? [{ clientId: p.invoice.clientId }] : [])] } })) })));
  const catOptions = CATEGORIES.filter((c) => c.type === "D").map((c) => <option key={c.id} value={c.id}>{c.id} · {c.label}</option>);
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title="Banque" subtitle="Prélèvements SEPA des cotisations et factures mensuelles, virements groupés aux intervenants, synchronisation du compte." actions={<Link href="/gestion/compta" className="btn-secondary">Comptabilité</Link>} />
      {!ready && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Pour les prélèvements, renseignez l&apos;<b>IBAN</b> de l&apos;association et son <b>identifiant créancier SEPA (ICS)</b>, à demander à votre banque, dans <Link href="/gestion/reglages" className="underline">Réglages › Association</Link>.</p>}

      <Card title={`Prélèvements à préparer (${debits.length})`}>
        {debits.length ? (
          <ActionForm action={prepareDebits} submit="Préparer la remise et prévenir les débiteurs" className="space-y-3">
            <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">{withMandate.map(({ p, ok }) => <tr key={p.id} className={ok ? "" : "opacity-60"}><td className="w-8 py-1.5"><input type="checkbox" name="pid" value={p.id} defaultChecked={ok && (!p.dueDate || p.dueDate <= new Date(Date.now() + (prenotif + 7) * 864e5))} disabled={!ok} /></td><td>{who(p)}</td><td className="text-xs text-slate-500">{p.invoice?.number ?? p.label}</td><td className="text-xs">{p.dueDate ? `échéance ${date(p.dueDate)}` : ""}</td><td className="text-xs">{ok ? "" : <span className="text-amber-700">pas de mandat</span>}</td><td className="text-right tabular-nums">{eur(p.amount)}</td></tr>)}</tbody></table>
            <label className="flex flex-wrap items-center gap-2 text-sm">Date de prélèvement <input name="date" type="date" defaultValue={iso(businessDay(prenotif))} className="input max-w-[11rem]" /><span className="text-xs text-slate-500">Les débiteurs sont prévenus par e-mail ; délai de prénotification réglé à {prenotif} jours (Réglages).</span></label>
          </ActionForm>
        ) : <p className="text-sm text-slate-500">Aucune échéance en prélèvement. Choisissez « Prélèvement SEPA » comme moyen de paiement d&apos;une adhésion (en 10 fois par exemple) ou d&apos;un contrat de facturation mensuelle.</p>}
      </Card>

      {rejected.length > 0 && <Card title={`Prélèvements rejetés (${rejected.length})`}><ul className="divide-y divide-slate-100 text-sm">{rejected.map((p) => <li key={p.id} className="flex items-center gap-3 py-1.5"><span className="flex-1">{who(p)} · {p.invoice?.number ?? p.label}</span><span className="text-xs text-rose-600">{p.rejectReason} ({date(p.rejectedAt)})</span><span className="tabular-nums">{eur(p.amount)}</span><form action={retryPayment.bind(null, p.id)}><button className="text-xs text-link-600 hover:underline">Prélever à nouveau</button></form></li>)}</ul></Card>}

      <Card title="Remises et ordres de virement">
        {batches.length ? <ul className="space-y-3">{batches.map((b) => (
          <li key={b.id} className="rounded-xl p-3 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-sm"><b>{b.kind === "DEBIT" ? "Prélèvements" : "Virements"} du {date(b.executionDate)}</b><span className="text-xs text-slate-500" title={`Fichier ${b.format}, référence ${b.msgId}`}>{b.count} opération(s)</span><span className="ml-auto font-semibold tabular-nums">{eur(b.total)}</span>
              <Badge className={b.status === "EXECUTEE" ? "bg-emerald-100 text-emerald-700" : b.status === "ANNULEE" ? "bg-slate-100 text-slate-500" : "bg-sky-100 text-sky-800"}>{b.status === "EXECUTEE" ? `exécutée${b.executedAt ? ` le ${date(b.executedAt)}` : ""}` : b.status === "ANNULEE" ? "annulée" : "à déposer"}</Badge></div>
            {b.status === "PREPAREE" && <div className="mt-2 flex flex-wrap gap-3 text-sm"><a href={`/api/banque/${b.id}`} className="btn-secondary py-1.5">Fichier XML pour la banque</a><form action={markBatchExecuted.bind(null, b.id)}><button data-confirm="Confirmer que la banque a exécuté cette remise ? Les échéances seront marquées payées et inscrites en comptabilité." className="btn-secondary py-1.5">✓ {b.kind === "DEBIT" ? "Crédit reçu" : "Virements partis"}</button></form><form action={cancelBatch.bind(null, b.id)}><button data-confirm="Annuler cette remise ? Les échéances repasseront « à préparer ». Ne le faites pas si le fichier a déjà été déposé à la banque." className="text-xs text-slate-500 hover:text-rose-600">annuler</button></form></div>}
            {b.kind === "DEBIT" && b.status === "EXECUTEE" && <details className="mt-1 text-xs"><summary className="cursor-pointer text-link-600">détail et rejets</summary><ul className="mt-1">{b.payments.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 py-0.5"><span className="flex-1">{who(p)} · {eur(p.amount)}</span>{p.rejectedAt ? <span className="text-rose-600">rejeté</span> : <ActionForm action={rejectPayment.bind(null, p.id)} submit="Enregistrer le rejet" small className="flex items-center gap-1"><label className="sr-only" htmlFor={`rej-${p.id}`}>Motif du rejet</label><select id={`rej-${p.id}`} name="reason" className="input py-0.5 text-xs"><option>Provision insuffisante (AM04)</option><option>Compte clôturé (AC04)</option><option>Opposition du débiteur (MD06 / MS02)</option><option>Coordonnées bancaires incorrectes (AC01)</option><option>Mandat absent ou invalide (MD01)</option><option>Autre motif</option></select></ActionForm>}</li>)}</ul></details>}
            {b.kind === "TRANSFER" && <p className="mt-1 text-xs text-slate-500">{b.transfers.map((t) => `${t.beneficiary} ${eur(t.amount)}`).join(" · ")}</p>}
          </li>))}</ul> : <p className="text-sm text-slate-500">Aucune remise.</p>}
        <p className="mt-3 text-xs text-slate-500">Déposez le fichier XML dans votre banque en ligne (rubrique « remise de fichiers », « prélèvements SEPA » ou « virements groupés »). La remise est aussi marquée exécutée toute seule quand son montant apparaît sur le relevé importé.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Virements à émettre (${transfers.length})`}>
          {transfers.length > 0 && <ActionForm action={prepareTransfers} submit="Préparer l'ordre de virements" small className="mb-4 space-y-2"><ul className="text-sm">{transfers.map((t) => <li key={t.id} className="flex items-center gap-2 py-1"><input type="checkbox" name="tid" value={t.id} defaultChecked /><span className="flex-1">{t.beneficiary} · <span className="text-xs text-slate-500">{t.label}</span></span><span className="tabular-nums">{eur(t.amount)}</span></li>)}</ul><input name="date" type="date" defaultValue={iso(businessDay(1))} className="input max-w-[11rem]" /></ActionForm>}
          <ActionForm action={addTransfer} submit="Ajouter" small reset className="grid gap-2 sm:grid-cols-2">
            <label><span className="label">Bénéficiaire</span><select name="userId" className="input"><option value="">Hors équipe (saisir le nom)</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}{u.iban ? " (IBAN connu)" : ""}</option>)}</select></label>
            <label><span className="label">Nom (si hors équipe)</span><input name="beneficiary" className="input" /></label>
            <label><span className="label">IBAN (vide si déjà connu)</span><input name="iban" className="input font-mono" /></label>
            <label><span className="label">Montant (€)</span><input name="amount" inputMode="decimal" className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Motif (visible par le bénéficiaire)</span><input name="label" placeholder="Cours de novembre, remboursement…" className="input" /></label>
            <label><span className="label">Compte de dépense</span><select name="category" defaultValue="604" className="input">{catOptions}</select></label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="remember" defaultChecked /> retenir l&apos;IBAN de l&apos;intervenant</label>
          </ActionForm>
          {transfers.length > 0 && <details className="mt-3 text-xs"><summary className="cursor-pointer text-slate-500">Retirer un virement de la liste</summary><ul className="mt-1">{transfers.map((t) => <li key={t.id} className="flex items-center gap-2 py-0.5"><span className="flex-1">{t.beneficiary} · {eur(t.amount)}</span><form action={deleteTransfer.bind(null, t.id)}><button data-confirm="Retirer ce virement de la liste ?" className="text-rose-600 hover:underline">retirer</button></form></li>)}</ul></details>}
        </Card>

        <Card title="Synchronisation du compte">
          {qontoConfigured() ? <>
            <p className="text-sm text-slate-600">Compte Qonto relié : les opérations sont récupérées chaque matin et rapprochées (factures, remises, écritures).{lastSync ? ` Dernière synchronisation : ${dateTime(lastSync.value)}.` : ""}</p>
            <ActionForm action={syncQonto} submit="Synchroniser maintenant" small className="mt-2"><></></ActionForm>
          </> : <div className="space-y-2 text-sm text-slate-600">
            <p><b>Qonto</b> : le compte peut se synchroniser tout seul. Créez une clé API dans Qonto (Paramètres › Intégrations et partenariats › Clé API) et transmettez-la à la personne qui a installé l&apos;application, qui la reliera.</p>
            <p><b>Autres banques</b> (Crédit Mutuel, Crédit Agricole, Caisse d&apos;Épargne, Crédit Coopératif, La Banque Postale…) : pas d&apos;API ouverte aux associations. Importez le relevé (CSV, OFX ou camt.053) dans <Link href="/gestion/compta" className="text-link-600 underline">Comptabilité</Link> : même rapprochement automatique.</p>
          </div>}
        </Card>
      </div>

      <Card title={`Mandats SEPA actifs (${mandates.length})`}>
        {mandates.length ? <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">{mandates.map((m) => <tr key={m.id}><td className="py-1.5"><Link href={m.memberId ? `/gestion/adherents/${m.memberId}` : `/gestion/clients/${m.clientId}`} className="text-link-600 hover:underline">{m.member ? `${m.member.firstName} ${m.member.lastName}` : m.client?.name}</Link></td><td className="text-xs">Réf. mandat <span className="font-mono">{m.rum}</span></td><td className="font-mono text-xs">{maskIban(m.iban)}</td><td className="text-xs">signé le {date(m.signedAt)} · {m.recurrent ? (m.firstDoneAt ? "récurrent" : "1er prélèvement à venir") : "ponctuel"}</td><td className="text-right"><form action={revokeMandate.bind(null, m.id)}><button data-confirm="Révoquer ce mandat de prélèvement ? Aucun prélèvement ne pourra plus être fait avec." className="text-xs text-slate-400 hover:text-rose-600">révoquer</button></form></td></tr>)}</tbody></table>
          : <p className="text-sm text-slate-500">Aucun mandat. Ils s&apos;enregistrent depuis la fiche de l&apos;adhérent ou du client.</p>}
      </Card>
    </div>
  );
}
