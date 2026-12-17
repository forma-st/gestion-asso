import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { ageAt, date, dateTime, eur, MEMBERSHIP_STATUSES, PAYMENT_METHODS, WEEKDAYS } from "@/lib/format";
import { parseLines } from "@/lib/memberships";
import { Back, Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { MemberFields } from "@/components/MemberFields";
import { PayFields } from "@/components/PayFields";
import { archiveMember, enroll, eraseMember, inviteMember, saveMember, setEnrollment } from "../actions";
import { addCard, addMembershipPayment, cancelMembership, createMembership, deletePayment, forceValidate, markPaid } from "../../adhesions/actions";
import { MandateForm } from "@/components/MandateForm";
import { revokeMandate } from "../../banque/actions";
import { maskIban } from "@/lib/sepa";
import { MODES } from "@/lib/billing";

export const metadata = { title: "Fiche adhérent" };
const ENR: Record<string, string> = { ACTIF: "inscrit", ESSAI: "essai / place réservée", ATTENTE: "liste d'attente", ARRETE: "arrêté" };

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const m = await db.member.findUnique({ where: { id }, include: {
    user: { select: { id: true, passwordHash: true, lastLoginAt: true } }, // jamais le secret 2FA ni plus que nécessaire
    client: { select: { id: true, name: true } },
    memberships: { orderBy: { createdAt: "desc" }, include: { season: true, payments: { orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }] } } },
    enrollments: { include: { group: { include: { season: true } } }, orderBy: { createdAt: "desc" } },
    attendances: { where: { session: { start: { gte: new Date(Date.now() - 365 * 864e5) } } }, select: { present: true } },
    mandates: { orderBy: { signedAt: "desc" } },
    contracts: { include: { group: true } },
    invoices: { orderBy: { createdAt: "desc" }, take: 12 },
    cards: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, include: { uses: { include: { session: { select: { start: true, group: { select: { name: true } } } } }, orderBy: { session: { start: "desc" } } } } },
  } });
  if (!m) notFound();
  const admin = isAdmin(me);
  if (!admin && !m.enrollments.some((e) => e.group.intervenantId === me.id)) notFound();
  const [season, seasons, a, household] = await Promise.all([
    currentSeason(),
    db.season.findMany({ orderBy: { start: "desc" }, include: { formulas: { where: { active: true }, orderBy: { position: "asc" } }, groups: { where: { active: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] } } }),
    getAsso(),
    m.householdId ? db.member.findMany({ where: { householdId: m.householdId, id: { not: m.id } }, select: { id: true, firstName: true, lastName: true } }) : [],
  ]);
  const age = ageAt(m.birthDate);
  const present = m.attendances.filter((x) => x.present).length;
  const target = seasons.find((x) => x.preOpen && !m.memberships.some((ms) => ms.seasonId === x.id && ms.status !== "ANNULEE")) ?? seasons.find((x) => x.id === season?.id && !m.memberships.some((ms) => ms.seasonId === x.id && ms.status !== "ANNULEE"));
  const healthOld = !m.healthDocAt || m.healthDocAt < new Date(Date.now() - (a.healthRule === "CERTIFICAT" ? 1 : Number(a.healthYears) || 3) * 365 * 864e5);
  return (
    <div className="max-w-5xl space-y-5">
      {m.client ? <Back href="/gestion/adherents?f=participants">Participants non adhérents</Back> : <Back href="/gestion/adherents">Adhérents</Back>}
      <PageHeader title={`${m.firstName} ${m.lastName}`} subtitle={<>{age != null && `${age} ans, `}{m.city ?? ""}{m.archived && ", archivé"}{household.length > 0 && <>, foyer : {household.map((h, i) => <span key={h.id}>{i ? ", " : ""}<Link href={`/gestion/adherents/${h.id}`} className="text-link-600 hover:underline">{h.firstName}</Link></span>)}</>}</>}
        actions={<>{m.phone && <a href={`tel:${m.phone}`} className="btn-secondary">Appeler</a>}{m.email && <a href={`mailto:${m.email}`} className="btn-secondary">E-mail</a>}</>} />

      {m.client && <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">Participant(e) d&apos;un cours donné pour <Link href={`/gestion/clients/${m.client.id}`} className="font-medium text-link-600 hover:underline">{m.client.name}</Link> : pas adhérent(e) de l&apos;association, ni cotisation ni certificat à demander.</p>}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-slate-500">Adhésion {season?.label}</div><div className="mt-1">{(() => { const ms = m.memberships.find((x) => x.seasonId === season?.id && x.status !== "ANNULEE"); return ms ? <Badge className={MEMBERSHIP_STATUSES[ms.status].color}>{MEMBERSHIP_STATUSES[ms.status].label}</Badge> : <span className="text-sm text-rose-600">non adhérent</span>; })()}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Présences (12 mois)</div><div className="mt-1 text-xl font-semibold">{present}<span className="text-sm font-normal text-slate-500"> / {m.attendances.length} pointées</span></div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Document santé</div><div className={`mt-1 text-sm font-medium ${healthOld ? "text-amber-700" : "text-emerald-700"}`}>{m.healthDocAt ? date(m.healthDocAt) : "manquant"}{m.healthDocUrl && <>, <a href={`/api/fichiers/prive/sante/${m.id}`} target="_blank" rel="noopener" className="text-link-600 hover:underline">voir</a></>}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Compte en ligne</div><div className="mt-1 text-sm">{m.user?.passwordHash ? <span className="text-emerald-700">✓ activé{m.user.lastLoginAt ? `, vu ${date(m.user.lastLoginAt)}` : ""}</span> : m.user ? "invitation envoyée" : "aucun"}</div>
          {admin && !m.user?.passwordHash && m.email && <form action={inviteMember.bind(null, m.id)}><button className="mt-1 text-xs text-link-600 hover:underline">{m.user ? "Renvoyer l'invitation" : "Inviter dans l'espace adhérent"}</button></form>}</div>
      </div>

      {(() => {
        const cardFormulas = seasons.find((x) => x.id === season?.id)?.formulas.filter((f) => f.kind === "CARTE") ?? [];
        if (!m.cards.length && !cardFormulas.length) return null;
        const left = m.cards.reduce((a, c) => a + c.total - c.used, 0);
        return (
          <Card title={`Cartes de séances${m.cards.length ? ` : ${left} séance(s) restante(s)` : ""}`}>
            {m.cards.length ? <div className="space-y-3">{m.cards.map((c) => (
              <div key={c.id} className="rounded-xl p-3 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-sm"><b className="flex-1">{c.label}</b><span className="tabular-nums">{c.used} / {c.total} utilisée(s)</span>{c.used >= c.total ? <Badge className="bg-rose-100 text-rose-700">terminée</Badge> : <Badge className="bg-emerald-100 text-emerald-700">{c.total - c.used} restante(s)</Badge>}</div>
                <div className="mt-2 flex gap-0.5" aria-hidden>{Array.from({ length: c.total }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < c.used ? "bg-slate-300" : "bg-emerald-500"}`} />)}</div>
                {c.uses.length > 0 && <p className="mt-2 text-xs text-slate-500">Décomptées : {c.uses.map((u) => `${date(u.session.start)}${u.session.group ? ` (${u.session.group.name})` : ""}`).join(", ")}</p>}
              </div>))}</div> : <p className="text-sm text-slate-500">Pas de carte en cours.</p>}
            <p className="mt-2 text-xs text-slate-500">Chaque présence pointée décompte une séance, sauf pour un cours suivi à l&apos;année. Retirer une présence recrédite la carte.</p>
            {admin && cardFormulas.length > 0 && <ActionForm action={addCard.bind(null, m.id)} submit={m.cards.length ? "Ajouter une nouvelle carte" : "Passer à la carte"} small className="mt-3 flex flex-wrap items-end gap-2"><select name="formulaId" aria-label="Formule de carte" className="input max-w-xs">{cardFormulas.map((f) => <option key={f.id} value={f.id}>{f.label} ({f.sessions} séances), {eur(f.price)}</option>)}</select></ActionForm>}
          </Card>
        );
      })()}

      {(!m.client || m.memberships.length > 0) && (
      <Card title="Adhésions et règlements">
        <div className="space-y-4">
          {m.memberships.map((ms) => {
            const paid = ms.payments.filter((p) => p.paidAt).reduce((x, p) => x + p.amount, 0);
            const due = ms.total - ms.discount;
            return (
              <div key={ms.id} className={`rounded-xl p-3 ring-1 ring-slate-200 ${ms.status === "ANNULEE" ? "opacity-50" : ""}`}>
                <div className="flex flex-wrap items-center gap-2"><b>Saison {ms.season.label}</b><Badge className={MEMBERSHIP_STATUSES[ms.status].color}>{MEMBERSHIP_STATUSES[ms.status].label}</Badge><span className="text-xs text-slate-500">via {ms.source.toLowerCase()}, {date(ms.createdAt)}</span><span className="ml-auto text-sm">payé <b>{eur(paid)}</b> / {eur(due)}</span></div>
                <ul className="mt-2 text-sm text-slate-600">{parseLines(ms.lines).map((l, i) => <li key={i}>· {l.label} — {eur(l.price)}</li>)}{ms.discount > 0 && <li>· Remise — {eur(-ms.discount)}</li>}</ul>
                {ms.notes && <p className="mt-1 text-xs text-slate-500">{ms.notes}</p>}
                {ms.payments.length > 0 && (
                  <table className="mt-2 w-full text-sm"><tbody className="divide-y divide-slate-100">
                    {ms.payments.map((p) => (
                      <tr key={p.id}><td className="py-1">{p.label}</td><td>{PAYMENT_METHODS[p.method]}{p.reference ? ` n° ${p.reference}` : ""}</td><td className="tabular-nums">{eur(p.amount)}</td>
                        <td className="text-xs">{p.paidAt ? <span className="text-emerald-700">reçu {date(p.paidAt)}{p.depositedAt ? ", en banque" : ""}</span> : <span className="text-amber-700">{p.dueDate ? `à encaisser le ${date(p.dueDate)}` : "en attente"}</span>}</td>
                        <td className="text-right text-xs">{admin && <span className="inline-flex gap-2">{!p.paidAt && <form action={markPaid.bind(null, p.id)}><button className="text-link-600 hover:underline">reçu ✓</button></form>}{p.paidAt && <a href={`/api/attestation/${p.id}`} target="_blank" className="text-link-600 hover:underline">attestation</a>}<form action={deletePayment.bind(null, p.id)}><button data-confirm="Supprimer ce règlement ? Il disparaîtra aussi de la comptabilité." className="text-slate-400 hover:text-rose-600" title="Supprimer">✕</button></form></span>}</td></tr>
                    ))}
                  </tbody></table>
                )}
                {admin && ms.status !== "ANNULEE" && (
                  <div className="mt-2 flex flex-wrap gap-3 text-sm">
                    {paid < due - 0.01 && <details className="w-full"><summary className="cursor-pointer text-link-600">+ Enregistrer un règlement</summary><div className="mt-2"><ActionForm action={addMembershipPayment.bind(null, ms.id)} submit="Enregistrer" reset><PayFields amount={due - paid} /></ActionForm></div></details>}
                    {ms.status !== "VALIDEE" && <form action={forceValidate.bind(null, ms.id)}><button className="text-xs text-link-600 hover:underline">Valider sans règlement (exonération)</button></form>}
                    <a href={`/api/attestation/adhesion/${ms.id}`} target="_blank" className="text-xs text-link-600 hover:underline">Attestation d&apos;adhésion (CE, mutuelle)</a>
                    <form action={cancelMembership.bind(null, ms.id)}><button data-confirm="Annuler cette adhésion ? L'adhérent(e) ne sera plus compté(e) pour la saison." className="text-xs text-slate-500 hover:text-rose-600">Annuler l&apos;adhésion</button></form>
                  </div>
                )}
              </div>
            );
          })}
          {!m.memberships.length && <p className="text-sm text-slate-500">Aucune adhésion.</p>}
          {admin && target && (
            <details open={!m.memberships.length} className="rounded-xl bg-brand-50/40 p-3"><summary className="cursor-pointer font-medium text-link-600">+ Nouvelle adhésion {target.label}</summary>
              <ActionForm action={createMembership.bind(null, m.id)} submit="Enregistrer l'adhésion" className="mt-3 space-y-3">
                <input type="hidden" name="seasonId" value={target.id} />
                <div className="space-y-2"><span className="label">Tarifs</span>{([["ADHESION", "Adhésion"], ["COTISATION", "À l'année"], ["CARTE", "À la carte : séances décomptées au pointage"], ["AUTRE", "Autres"]] as const).map(([k, t]) => { const fs = target.formulas.filter((f) => (k === "AUTRE" ? !["ADHESION", "COTISATION", "CARTE"].includes(f.kind) : f.kind === k)); return fs.length ? <div key={k}><div className="mb-1 text-xs font-medium text-slate-500">{t}</div><div className="grid gap-1 sm:grid-cols-2">{fs.map((f) => <label key={f.id} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-sm ring-1 ring-slate-200"><input type="checkbox" name="formula" value={f.id} defaultChecked={f.kind === "ADHESION"} /> <span className="flex-1">{f.label}{f.reduced ? " (réduit)" : ""}{f.kind === "CARTE" && <span className="text-xs text-slate-500"> ({f.sessions} séances)</span>}</span><b>{eur(f.price)}</b></label>)}</div></div> : null; })}</div>
                <div><span className="label">Cours</span><div className="grid gap-1 sm:grid-cols-2">{target.groups.map((g) => <label key={g.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="group" value={g.id} defaultChecked={m.enrollments.some((e) => e.group.name === g.name)} /> {g.name}, {WEEKDAYS[g.weekday]} {g.startTime}</label>)}</div></div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="family" defaultChecked={!!m.householdId} /> Remise famille ({a.familyDiscount} %)</label>
                  <label><span className="label">Autre remise (€)</span><input name="discount" inputMode="decimal" className="input" /></label>
                  <label><span className="label">Motif</span><input name="discountReason" placeholder="étudiant, arrivée en cours d'année…" className="input" /></label>
                </div>
                <PayFields optional />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pre" /> Simple préinscription (confirmation et règlement plus tard)</label>
              </ActionForm>
            </details>
          )}
        </div>
      </Card>
      )}

      <Card title="Cours">
        <ul className="divide-y divide-slate-100 text-sm">
          {m.enrollments.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 py-2"><span className="h-3 w-3 rounded-full" style={{ background: e.group.color }} /><Link href={`/gestion/groupes/${e.group.id}`} className="font-medium hover:underline">{e.group.name}</Link><span className="text-slate-500">{WEEKDAYS[e.group.weekday]} {e.group.startTime}, {e.group.season.label}</span><Badge className="bg-slate-100 text-slate-600">{ENR[e.status]}</Badge>
              <span className="ml-auto flex gap-2 text-xs">{e.status !== "ACTIF" && <form action={setEnrollment.bind(null, e.id, "ACTIF")}><button className="text-link-600 hover:underline">inscrire</button></form>}{e.status !== "ARRETE" && <form action={setEnrollment.bind(null, e.id, "ARRETE")}><button className="text-slate-500 hover:underline">arrêter</button></form>}</span></li>
          ))}
          {!m.enrollments.length && <li className="py-2 text-slate-500">Inscrit(e) à aucun cours.</li>}
        </ul>
        {season && <ActionForm action={enroll.bind(null, m.id)} submit="Ajouter" small reset className="mt-3 flex flex-wrap items-end gap-2"><select name="groupId" aria-label="Cours" className="input max-w-xs"><option value="">Cours…</option>{seasons.flatMap((x) => x.groups.map((g) => <option key={g.id} value={g.id}>{x.label}, {g.name}</option>))}</select><select name="status" aria-label="Statut d'inscription" className="input max-w-[12rem]"><option value="ACTIF">inscrit</option><option value="ESSAI">cours d&apos;essai</option><option value="ATTENTE">liste d&apos;attente</option></select></ActionForm>}
      </Card>

      {admin && (
        <Card title="Prélèvement et paiement au mois">
          {m.mandates.length > 0 && <ul className="mb-3 space-y-1 text-sm">{m.mandates.map((x) => <li key={x.id} className={`flex flex-wrap items-center gap-2 ${x.status === "ACTIF" ? "" : "opacity-50"}`}><span className="font-mono text-xs">{x.rum}</span><span>{x.debtorName}</span><span className="font-mono text-xs">{maskIban(x.iban)}</span><span className="text-xs text-slate-500">signé le {date(x.signedAt)}{x.status !== "ACTIF" ? ", révoqué" : x.firstDoneAt ? ", déjà utilisé" : ""}</span>{x.status === "ACTIF" && <form action={revokeMandate.bind(null, x.id)}><button data-confirm="Révoquer ce mandat de prélèvement ? Aucun prélèvement ne pourra plus être fait avec." className="text-xs text-slate-400 hover:text-rose-600">révoquer</button></form>}</li>)}</ul>}
          <MandateForm memberId={m.id} defaultName={`${m.firstName} ${m.lastName}`} />
          <div className="mt-3 border-t border-slate-100 pt-3 text-sm">
            {m.contracts.length ? <ul>{m.contracts.map((k) => <li key={k.id}><Link href={`/gestion/facturation/${k.id}`} className="text-link-600 hover:underline">{k.label}</Link> <span className="text-xs text-slate-500">{MODES[k.mode]}, {eur(k.unitPrice)}{k.active ? "" : ", arrêté"}</span></li>)}</ul> : <p className="text-slate-500">Cours payés au mois (au lieu d&apos;une cotisation annuelle) : <Link href={`/gestion/facturation?member=${m.id}`} className="text-link-600 underline">créer une facturation mensuelle</Link>.</p>}
            {m.invoices.length > 0 && <p className="mt-1 text-xs text-slate-500">Factures : {m.invoices.map((i, k) => <span key={i.id}>{k ? ", " : ""}<Link href={`/gestion/factures/${i.id}`} className="text-link-600 hover:underline">{i.number ?? "brouillon"}</Link></span>)}</p>}
          </div>
        </Card>
      )}

      {admin ? (
        <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold">Fiche et coordonnées</summary>
          <div className="border-t border-slate-100 p-5"><ActionForm action={saveMember.bind(null, m.id)} submit="Enregistrer"><MemberFields m={m} households={(await db.member.findMany({ where: { archived: false, id: { not: m.id } }, orderBy: { lastName: "asc" }, select: { id: true, firstName: true, lastName: true } })).map((x) => ({ id: x.id, name: `${x.lastName} ${x.firstName}` }))} /></ActionForm>
            <p className="mt-3 text-xs text-slate-500">Consentement RGPD : {m.rgpdConsentAt ? dateTime(m.rgpdConsentAt) : "non recueilli"}, fiche créée le {date(m.createdAt)}</p>
            <div className="mt-3 flex gap-4 text-xs"><form action={archiveMember.bind(null, m.id, !m.archived)}><button data-confirm="Archiver ou désarchiver cette fiche ?" className="text-slate-500 hover:underline">{m.archived ? "Désarchiver" : "Archiver (ne fait plus partie de l'asso)"}</button></form>
              <details><summary className="cursor-pointer text-rose-600">Effacer définitivement (RGPD)</summary><form action={eraseMember.bind(null, m.id)} className="mt-1"><button data-confirm="Effacer définitivement cette fiche ? Action irréversible (les écritures comptables restent, sans nom)." className="rounded bg-rose-600 px-2 py-1 text-[#fff]">Confirmer l&apos;effacement</button><span className="ml-2 text-slate-500">les écritures comptables restent, sans nom</span></form></details></div>
          </div>
        </details>
      ) : (
        <Card title="Contacts"><p className="text-sm">{m.phone ?? "—"}, {m.email ?? "—"}</p>{m.emergencyName && <p className="mt-1 text-sm">{m.emergencyName} {m.emergencyPhone}</p>}{m.guardianName && <p className="mt-1 text-sm">{m.guardianName} {m.guardianPhone}</p>}</Card>
      )}
    </div>
  );
}
