import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { eur, longDate, time } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { EventFields } from "./EventFields";
import { saveEvent } from "./actions";

export const metadata = { title: "Événements" };

export default async function Events() {
  const me = await requireStaff();
  const events = await db.event.findMany({ orderBy: { start: "desc" }, include: { registrations: { select: { seats: true, volunteer: true } } } });
  const now = new Date();
  const up = events.filter((e) => e.end >= now).reverse(), past = events.filter((e) => e.end < now);
  const Row = ({ e }: { e: (typeof events)[number] }) => {
    const seats = e.registrations.filter((r) => !r.volunteer).reduce((a, r) => a + r.seats, 0), vol = e.registrations.filter((r) => r.volunteer).length;
    return (
      <Link href={`/gestion/evenements/${e.id}`} className="card flex flex-wrap items-center gap-3 p-4 hover:shadow-md">
        <div className="w-14 rounded-xl bg-amber-50 py-1 text-center"><div className="text-lg font-semibold text-amber-700">{new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris" }).format(e.start)}</div><div className="text-[10px] uppercase text-amber-700">{new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Europe/Paris" }).format(e.start)}</div></div>
        <div className="min-w-0 flex-1"><b>{e.title}</b><div className="text-sm capitalize text-slate-500">{longDate(e.start)} · {time(e.start)}{e.location ? ` · ${e.location}` : ""}</div></div>
        <div className="flex flex-wrap gap-2 text-xs">{e.price > 0 && <Badge className="bg-slate-100 text-slate-600">{eur(e.price)}</Badge>}<Badge className="bg-sky-100 text-sky-800">{seats}{e.capacity ? ` / ${e.capacity}` : ""} participant(s)</Badge>{e.volunteersNeeded > 0 && <Badge className={vol >= e.volunteersNeeded ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}>🙋 {vol} / {e.volunteersNeeded} bénévoles</Badge>}{!e.publicVisible && <Badge className="bg-slate-100 text-slate-500">interne</Badge>}</div>
      </Link>
    );
  };
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🎉 Événements" subtitle="Téléthon, stages, portes ouvertes, sorties, AG… inscriptions, bénévoles et recettes." />
      <div className="space-y-2">{up.map((e) => <Row key={e.id} e={e} />)}{!up.length && <p className="text-sm text-slate-500">Aucun événement à venir.</p>}</div>
      {isAdmin(me) && <details className="card" open={!events.length}><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouvel événement</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveEvent.bind(null, null)} submit="Créer l'événement"><EventFields /></ActionForm></div></details>}
      {past.length > 0 && <details><summary className="cursor-pointer text-sm text-slate-500">Événements passés ({past.length})</summary><div className="mt-2 space-y-2">{past.map((e) => <Row key={e.id} e={e} />)}</div></details>}
    </div>
  );
}
