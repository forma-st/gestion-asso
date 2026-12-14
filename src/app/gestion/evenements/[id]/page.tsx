import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date, eur, longDate, PAYMENT_METHODS, time } from "@/lib/format";
import { baseUrl } from "@/lib/urls";
import { Back, Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { EventFields } from "../EventFields";
import { FORUM_DOCS, FORUM_NOTE, forumMail } from "@/lib/forum";
import { addEventIncome, addRegistration, deleteEvent, deleteRegistration, payRegistration, saveEvent } from "../actions";

export const metadata = { title: "Événement" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const e = await db.event.findUnique({ where: { id }, include: { registrations: { orderBy: { createdAt: "asc" }, include: { payments: true } } } });
  if (!e) notFound();
  const admin = isAdmin(me);
  const [members, entries] = await Promise.all([
    db.member.findMany({ where: { archived: false }, orderBy: { lastName: "asc" }, select: { id: true, firstName: true, lastName: true }, take: 1000 }),
    db.entry.findMany({ where: { reference: `EVT:${id}` }, orderBy: { date: "asc" } }),
  ]);
  const forum = e.kind === "FORUM";
  const [joined, mailText] = forum ? await Promise.all([
    db.membership.count({ where: { notes: { contains: FORUM_NOTE }, createdAt: { gte: new Date(+e.start - 864e5) } } }),
    forumMail(e.id),
  ]) : [0, ""];
  const regPaid = e.registrations.flatMap((r) => r.payments).filter((p) => p.paidAt).reduce((a, p) => a + p.amount, 0);
  const other = entries;
  const income = regPaid + other.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0);
  const spent = other.filter((x) => x.amount < 0).reduce((a, x) => a + x.amount, 0);
  const parts = e.registrations.filter((r) => !r.volunteer), vols = e.registrations.filter((r) => r.volunteer);
  const seats = parts.reduce((a, r) => a + r.seats, 0);
  const Reg = ({ r }: { r: (typeof e.registrations)[number] }) => { const paid = r.payments.filter((p) => p.paidAt).reduce((a, p) => a + p.amount, 0); return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm"><b>{r.name}</b>{r.seats > 1 && <span className="text-xs">× {r.seats}</span>}<span className="text-xs text-slate-500">{[r.email, r.phone].filter(Boolean).join(", ")}</span>{r.note && <span className="text-xs italic text-slate-500">« {r.note} »</span>}
      <span className="ml-auto flex items-center gap-2 text-xs">{r.amount > 0 && (paid >= r.amount ? <Badge className="bg-emerald-100 text-emerald-700">payé {eur(paid)}</Badge> : <Badge className="bg-amber-100 text-amber-800">reste {eur(r.amount - paid)}</Badge>)}
        {admin && r.amount > paid && <details><summary className="cursor-pointer text-link-600">encaisser</summary><ActionForm action={payRegistration.bind(null, r.id)} submit="Encaisser" small className="mt-1 flex gap-1"><input name="amount" defaultValue={(r.amount - paid).toFixed(2)} className="input w-20 py-1" /><select name="method" className="input py-1">{Object.entries(PAYMENT_METHODS).filter(([k]) => ["ESPECES", "CHEQUE", "VIREMENT", "CB"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></ActionForm></details>}
        {admin && <form action={deleteRegistration.bind(null, r.id)}><button data-confirm="Supprimer cette inscription ?" className="text-slate-400 hover:text-rose-600">✕</button></form>}</span></li>); };
  return (
    <div className="max-w-5xl space-y-5">
      <Back href="/gestion/evenements">Événements</Back>
      <PageHeader title={e.title} subtitle={<span className="first-letter:uppercase">{longDate(e.start)}, {time(e.start)}–{time(e.end)}{e.location ? `, ${e.location}` : ""}</span>} actions={e.publicVisible && <CopyLink url={`${baseUrl()}/evenements/${e.id}`} label="Lien d'inscription public" />} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-slate-500">Participants</div><div className="text-2xl font-semibold">{seats}{e.capacity ? <span className="text-base text-slate-400"> / {e.capacity}</span> : ""}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Bénévoles</div><div className="text-2xl font-semibold">{vols.length}<span className="text-base text-slate-400"> / {e.volunteersNeeded}</span></div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Recettes</div><div className="text-2xl font-semibold text-emerald-700">{eur(income)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Résultat</div><div className="text-2xl font-semibold">{eur(income + spent)}</div><div className="text-xs text-slate-500">dépenses {eur(-spent)}</div></div>
      </div>
      {forum && (
        <Card title="Kit du forum">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="text-sm text-slate-600">Documents générés avec les cours et tarifs publiés de la saison{e.offer ? " et votre offre du jour" : ""}. Le QR code mène au formulaire d&apos;adhésion : les adhésions faites depuis le forum sont repérées.</p>
              <ul className="mt-3 space-y-1.5 text-sm">{Object.entries(FORUM_DOCS).map(([k, l]) => <li key={k}><a href={`/api/forum/${e.id}/${k}`} target="_blank" rel="noopener" className="text-link-600 hover:underline">{l}</a></li>)}</ul>
              <div className="mt-3 flex flex-wrap gap-6 text-sm"><div><div className="text-2xl font-semibold">{parts.length}</div>contact(s) pris</div><div><div className="text-2xl font-semibold text-emerald-700">{joined}</div>adhésion(s) depuis le forum</div></div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <b>À préparer</b>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
                <li>Flyers imprimés (compter 1 pour 10 visiteurs attendus) et 2 affiches</li>
                <li>Bulletins papier, stylos, carnet de reçus, fonds de caisse</li>
                <li>Tapis et une démonstration courte (5 minutes, toutes les heures)</li>
                <li>Planning des bénévoles du stand ({vols.length} / {e.volunteersNeeded || "?"})</li>
                <li>Feuille « Restons en contact », puis saisie des contacts ci-dessous</li>
              </ul>
            </div>
          </div>
          {parts.length > 0 && <p className="mt-4 text-sm"><a href={`mailto:?bcc=${parts.map((r) => r.email).filter(Boolean).join(",")}&subject=${encodeURIComponent(`Suite au ${e.title}`)}&body=${encodeURIComponent(mailText)}`} className="btn-secondary">Écrire aux contacts (planning et lien d&apos;adhésion)</a></p>}
        </Card>
      )}
      <Card title={forum ? `Contacts pris au stand (${parts.length})` : `Participants (${parts.length})`}><ul className="divide-y divide-slate-100">{parts.map((r) => <Reg key={r.id} r={r} />)}{!parts.length && <li className="py-2 text-sm text-slate-500">Aucun inscrit.</li>}</ul></Card>
      <Card title={forum ? `Bénévoles du stand (${vols.length})` : `Bénévoles (${vols.length})`}><ul className="divide-y divide-slate-100">{vols.map((r) => <Reg key={r.id} r={r} />)}{!vols.length && <li className="py-2 text-sm text-slate-500">Aucun bénévole pour l&apos;instant.</li>}</ul></Card>
      <Card title={forum ? "+ Ajouter un contact ou un bénévole" : "+ Inscrire quelqu'un"}>
        <ActionForm action={addRegistration.bind(null, e.id)} submit="Inscrire" reset className="grid items-end gap-2 sm:grid-cols-4">
          <select name="memberId" className="input"><option value="">Adhérent…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.lastName} {m.firstName}</option>)}</select>
          <input name="name" placeholder="ou nom (extérieur)" className="input" /><input name="email" type="email" placeholder="e-mail" className="input" /><input name="seats" type="number" min={1} defaultValue={1} className="input" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="volunteer" /> bénévole</label>
          <input name="amount" placeholder={`montant (${e.price} €/pers.)`} className="input" />
          <select name="method" className="input"><option value="">pas encore payé</option>{Object.entries(PAYMENT_METHODS).filter(([k]) => ["ESPECES", "CHEQUE", "VIREMENT", "CB"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="note" placeholder="note (allergie, poste…)" className="input" />
        </ActionForm>
      </Card>
      {admin && (
        <Card title="Recettes et dépenses de l'événement">
          <ul className="mb-3 divide-y divide-slate-100 text-sm">{other.map((x) => <li key={x.id} className="flex gap-3 py-1"><span className="w-24 text-xs text-slate-500">{date(x.date)}</span><span className="flex-1">{x.label}</span><span className={`tabular-nums ${x.amount < 0 ? "text-rose-600" : "text-emerald-700"}`}>{eur(x.amount)}</span></li>)}</ul>
          <ActionForm action={addEventIncome.bind(null, e.id)} submit="Ajouter" reset className="grid items-end gap-2 sm:grid-cols-4"><input name="label" placeholder="Buvette, tombola, urne de dons…" className="input" /><input name="amount" inputMode="decimal" placeholder="montant" className="input" /><select name="method" className="input"><option value="ESPECES">Espèces</option><option value="CHEQUE">Chèque</option><option value="CB">Carte</option><option value="VIREMENT">Virement</option></select><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="expense" /> c&apos;est une dépense</label></ActionForm>
          <p className="mt-2 text-xs text-slate-500">Téléthon : les sommes collectées pour l&apos;AFM sont reversées — saisissez le reversement en dépense pour un solde à zéro.</p>
        </Card>
      )}
      {admin && <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold">Modifier l&apos;événement</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveEvent.bind(null, e.id)} submit="Enregistrer"><EventFields e={e} /></ActionForm><form action={deleteEvent.bind(null, e.id)} className="mt-3"><button data-confirm="Supprimer cet événement et ses inscriptions ?" className="text-xs text-rose-600 hover:underline">Supprimer l&apos;événement</button></form></div></details>}
    </div>
  );
}
