import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { date, dateTime, eur, longDate, PAYMENT_METHODS, time } from "@/lib/format";
import { baseUrl } from "@/lib/urls";
import { BOOKING_STATUSES, GIFT_STATUSES, isExpired, openSessions, remaining } from "@/lib/gifts";
import { Back, Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { bookForRecipient, cancelBooking, cancelGift, extendGift, fixDate, markDone, markGiftPaid, resendGift } from "../actions";

export const metadata = { title: "Bon cadeau" };
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

export default async function GiftCardPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const admin = me.role === "ADMIN";
  const { id } = await params;
  const g = await db.giftCard.findUnique({ where: { id }, include: { template: true, bookings: { orderBy: { createdAt: "desc" } } } });
  if (!g) notFound();
  const sessions = await db.session.findMany({ where: { id: { in: g.bookings.map((b) => b.sessionId).filter((x): x is string => !!x) } }, include: { group: true } });
  const open = g.bookings.filter((b) => b.status === "DEMANDE" || b.status === "CONFIRME");
  const free = g.status === "ACTIF" && g.mode === "COURS" && remaining(g) > open.length ? await openSessions(g.groupIds) : [];
  const st = g.status === "ACTIF" && isExpired(g) ? { label: "Expiré", color: "bg-rose-100 text-rose-700" } : GIFT_STATUSES[g.status];
  return (
    <div className="max-w-4xl space-y-5">
      <Back href="/gestion/bons-cadeaux">Bons cadeaux</Back>
      <PageHeader title={`${g.template?.emoji ?? "🎁"} ${g.title}`} subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{g.code}</span><Badge className={st.color}>{st.label}</Badge><span>{eur(g.amount)}, {g.source === "SITE" ? "acheté en ligne" : "vendu au bureau"} le {date(g.createdAt)}</span></span>}
        actions={<><a href={`/api/bon/${g.token}/pdf`} target="_blank" className="btn-secondary">📄 Carte PDF</a><CopyLink url={`${baseUrl()}/bon/${g.token}`} label="Lien du bon" /></>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Offert par</div><b>{g.buyerName}</b><div className="text-slate-600">{g.buyerEmail}</div></div>
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Pour</div><b>{g.recipientName}</b><div className="text-slate-600">{g.recipientEmail ?? "e-mail non connu"}</div>{g.memberId && <Link href={`/gestion/adherents/${g.memberId}`} className="text-xs text-link-600 hover:underline">Voir la fiche adhérent</Link>}</div>
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Séances</div><b>{g.used} / {g.sessions} faite(s)</b><div className="text-slate-600">valable jusqu&apos;au {date(g.expiresAt)}{g.method ? `, réglé : ${PAYMENT_METHODS[g.method] ?? g.method}` : ""}</div></div>
      </div>
      {g.message && <p className="card p-4 text-sm italic">« {g.message} »</p>}
      {g.status === "EN_ATTENTE" && admin && (
        <Card title="En attente de règlement">
          <ActionForm action={markGiftPaid.bind(null, g.id)} submit="Règlement reçu : activer et envoyer" className="flex flex-wrap items-end gap-3">
            <label><span className="label">Moyen</span><select name="method" className="input">{["CHEQUE", "ESPECES", "VIREMENT", "CHEQUES_VACANCES"].map((k) => <option key={k} value={k}>{PAYMENT_METHODS[k]}</option>)}</select></label>
            <label><span className="label">N° / référence</span><input name="reference" className="input" /></label>
          </ActionForm>
        </Card>
      )}
      <Card title="Séances">
        <ul className="divide-y divide-slate-100">{g.bookings.map((b) => { const s = sessions.find((x) => x.id === b.sessionId); return (
          <li key={b.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <Badge className={BOOKING_STATUSES[b.status].color}>{BOOKING_STATUSES[b.status].label}</Badge>
            <div className="min-w-0 flex-1"><div className="font-medium first-letter:uppercase">{b.start ? `${longDate(b.start)} à ${time(b.start)}` : "Date à fixer"}{s?.group ? `, ${s.group.name}` : ""}</div>
              <div className="text-xs text-slate-500">{b.name}{b.email ? `, ${b.email}` : ""}{b.phone ? `, ${b.phone}` : ""}, {dateTime(b.createdAt)}</div>
              {b.wishes && <div className="text-xs">Disponibilités : {b.wishes}</div>}{b.message && <div className="text-xs">« {b.message} »</div>}</div>
            {b.status === "CONFIRME" && <form action={markDone.bind(null, b.id)}><button className="btn-secondary py-1.5 text-xs">✓ Séance faite</button></form>}
            {(b.status === "DEMANDE" || b.status === "CONFIRME") && <form action={cancelBooking.bind(null, b.id)}><button className="text-xs text-slate-500 hover:text-rose-600">annuler</button></form>}
            {b.status === "DEMANDE" && <div className="w-full rounded-xl bg-amber-50 p-3"><ActionForm action={fixDate.bind(null, b.id)} submit="Fixer le rendez-vous" small className="flex flex-wrap items-end gap-2"><input name="day" type="date" required aria-label="Jour" className="input w-auto" /><input name="time" type="time" required aria-label="Heure" className="input w-auto" /></ActionForm></div>}
          </li>); })}
          {!g.bookings.length && <li className="py-3 text-sm text-slate-500">Pas encore de séance réservée. Au pointage, la personne apparaît avec la mention « bon cadeau » et la séance est décomptée quand elle est pointée présente.</li>}
        </ul>
        {free.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-link-600">+ Inscrire à une séance (la personne a appelé)</summary>
          <ActionForm action={bookForRecipient.bind(null, g.id)} submit="Réserver" small className="mt-2 flex flex-wrap items-end gap-2"><select name="sessionId" aria-label="Séance" className="input max-w-md">{free.slice(0, 40).map((s) => <option key={s.id} value={s.id}>{longDate(s.start)} {time(s.start)}, {s.group!.name}</option>)}</select></ActionForm></details>}
      </Card>
      {admin && <Card title="Gestion du bon">
        <div className="flex flex-wrap items-start gap-6">
          {g.status !== "EN_ATTENTE" && g.status !== "ANNULE" && <form action={resendGift.bind(null, g.id)}><button className="btn-secondary">Renvoyer le bon par e-mail</button><p className="mt-1 text-xs text-slate-500">{g.sentAt ? `Envoyé le ${dateTime(g.sentAt)}` : "Pas encore envoyé"}</p></form>}
          <ActionForm action={extendGift.bind(null, g.id)} submit="Prolonger" small className="flex flex-wrap items-end gap-2"><label><span className="label">Valable jusqu&apos;au</span><input name="until" type="date" defaultValue={ymd(g.expiresAt)} className="input" /></label></ActionForm>
          {g.status !== "ANNULE" && g.status !== "UTILISE" && <details><summary className="cursor-pointer text-sm text-rose-600">Annuler le bon</summary><form action={cancelGift.bind(null, g.id)} className="mt-2"><button className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm text-[#fff]">Confirmer l&apos;annulation</button></form></details>}
        </div>
      </Card>}
    </div>
  );
}
