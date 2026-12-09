import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { date, eur, longDate, time } from "@/lib/format";
import { BOOKING_STATUSES, isExpired, openSessions, remaining } from "@/lib/gifts";
import { BookForm } from "./BookForm";
import { cancelMyBooking } from "../actions";

export const metadata = { title: "Votre bon cadeau", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function GiftPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const g = await db.giftCard.findUnique({ where: { token }, include: { template: true, bookings: { orderBy: { createdAt: "desc" } } } });
  if (!g) notFound();
  const a = await getAsso();
  const active = g.bookings.filter((b) => b.status === "DEMANDE" || b.status === "CONFIRME");
  const sessionsOf = await db.session.findMany({ where: { id: { in: active.map((b) => b.sessionId).filter((x): x is string => !!x) } }, include: { group: { include: { facility: true } } } });
  const left = remaining(g) - active.length;
  const canBook = g.status === "ACTIF" && !isExpired(g) && left > 0;
  const open = canBook && g.mode !== "DEMANDE" ? (await openSessions(g.groupIds)).filter((s) => !active.some((b) => b.sessionId === s.id)) : [];
  const color = g.template?.color ?? a.siteColor;
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <section aria-label="Bon cadeau" className="relative overflow-hidden rounded-[28px] p-7 text-white shadow-xl" style={{ background: `radial-gradient(ellipse at 90% 0%, color-mix(in srgb, ${a.siteAccent} 55%, transparent), transparent 55%), linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 50%, #0e1a17))` }}>
        <div aria-hidden className="absolute -top-4 -right-2 text-[110px] leading-none opacity-20">{g.template?.emoji ?? ""}</div>
        <p className="text-xs tracking-[.25em] uppercase opacity-80">Bon cadeau · {a.name}</p>
        <h1 className="mt-3 max-w-md text-3xl leading-tight font-semibold">{g.title}</h1>
        <p className="mt-2 opacity-90">Pour <b>{g.recipientName}</b>, de la part de {g.buyerName}</p>
        {g.message && <p className="mt-4 max-w-md rounded-2xl bg-[rgba(255,255,255,.14)] p-3 text-sm italic">« {g.message} »</p>}
        <div className="mt-6 flex flex-wrap items-end justify-between gap-3"><div><div className="text-xs opacity-75">Code</div><div className="font-mono text-xl tracking-widest">{g.code}</div></div><div className="text-right text-sm opacity-90">{g.sessions > 1 ? `${g.sessions} séances · ` : ""}valable jusqu&apos;au {date(g.expiresAt)}</div></div>
      </section>
      <div className="flex justify-center"><a href={`/api/bon/${g.token}/pdf`} className="site-btn-ghost">Carte à imprimer (PDF)</a></div>
      {g.status === "EN_ATTENTE" && <p className="site-card p-4 text-sm">Ce bon sera valable dès réception du règlement ({eur(g.amount)}).</p>}
      {g.status === "ANNULE" && <p className="site-card p-4 text-sm text-[#b42318]">Ce bon a été annulé.</p>}
      {g.status === "UTILISE" && <p className="site-card p-4 text-sm">Ce bon a été utilisé. Merci, et au plaisir de vous revoir sur le tapis !</p>}
      {g.status === "ACTIF" && isExpired(g) && <p className="site-card p-4 text-sm text-[#b45309]">Ce bon a expiré le {date(g.expiresAt)}. Contactez-nous{a.email ? ` : ${a.email}` : ""}.</p>}
      {active.length > 0 && (
        <section className="site-card p-5">
          <h2 className="mb-3 text-lg font-semibold">Vos séances</h2>
          <ul className="space-y-3">{active.map((b) => { const s = sessionsOf.find((x) => x.id === b.sessionId); return (
            <li key={b.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className={`badge ${BOOKING_STATUSES[b.status].color}`}>{BOOKING_STATUSES[b.status].label}</span>
              <span className="flex-1">{s ? <><b className="first-letter:uppercase">{longDate(s.start)} à {time(s.start)}</b> · {s.group?.name}{s.group?.facility ? ` · ${s.group.facility.name}` : ""}</> : b.start ? <b className="first-letter:uppercase">{longDate(b.start)} à {time(b.start)}</b> : `Disponibilités envoyées : ${b.wishes}`}</span>
              {(!b.start || b.start.getTime() - Date.now() > 24 * 3600e3) && <form action={cancelMyBooking.bind(null, g.token, b.id)}><button className="text-xs text-[#6b7570] underline">changer de séance</button></form>}
            </li>); })}</ul>
          {active.some((b) => b.status === "CONFIRME") && <p className="mt-3 text-sm text-[#1e6b4b]">✓ Votre place est réservée. Arrivez 10 minutes avant, en tenue souple : les tapis sont prêtés.</p>}
        </section>
      )}
      {canBook && (
        <section className="site-card p-5 sm:p-6">
          <h2 className="text-xl font-semibold">{g.mode === "DEMANDE" ? "Proposez vos disponibilités" : "Choisissez votre séance"}</h2>
          <p className="mt-1 mb-5 text-sm text-[#6b7570]">{g.mode === "DEMANDE" ? "Nous vous recontactons pour fixer le rendez-vous." : "Les séances affichées ont encore de la place."}{g.sessions > 1 ? ` Il reste ${left} séance(s) à réserver sur ce bon.` : ""}</p>
          <BookForm token={g.token} mode={g.mode} defaults={{ name: g.recipientName, email: g.recipientEmail ?? "" }}
            sessions={open.map((s) => ({ id: s.id, start: s.start.toISOString(), group: s.group!.name, color: s.group!.color, place: s.group!.facility?.name ?? "", with: s.group!.intervenant?.name.split(" ")[0] ?? "", left: s.group!.capacity != null ? s.group!.capacity - s.taken : null }))} />
        </section>
      )}
    </main>
  );
}
