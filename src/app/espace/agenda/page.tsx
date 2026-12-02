import { requireMember } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { agendaItems, calendarTokenFor } from "@/lib/agenda";
import { parisParts, time } from "@/lib/format";
import { AgendaShare } from "@/components/AgendaShare";
import { renewCalendarLink } from "../actions";

export const metadata = { title: "Agenda" };
const month = (d: Date) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(d);
const day = (d: Date) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "Europe/Paris" }).format(d);

export default async function Agenda() {
  const u = await requireMember();
  const [a, token] = await Promise.all([getAsso(), calendarTokenFor(u.id)]);
  const items = await agendaItems({ kind: "USER", userId: u.id, role: u.role, memberId: u.memberId }, new Date(Date.now() - 3600e3), new Date(Date.now() + 120 * 864e5));
  const byMonth = new Map<string, typeof items>();
  for (const i of items) { const k = `${parisParts(i.start).y}-${parisParts(i.start).m}`; byMonth.set(k, [...(byMonth.get(k) ?? []), i]); }
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-semibold">Agenda</h1><p className="text-sm text-slate-500">{u.role === "ADHERENT" && !a.agendaMembersAll ? "Vos cours" : "Les cours"} et les événements de l&apos;association, pour les 4 prochains mois.</p></div>
      <div className="card p-4"><AgendaShare token={token} renew={renewCalendarLink} /></div>
      {[...byMonth].map(([k, list]) => (
        <section key={k} className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-600">{month(list[0].start)}</h2>
          {list.map((i) => (
            <div key={i.id} className={`card flex items-center gap-3 border-l-4 p-3 text-sm ${i.cancelled ? "opacity-60" : ""}`} style={{ borderLeftColor: i.kind === "EVENEMENT" ? "var(--today)" : i.color }}>
              <div className="w-16 shrink-0 text-xs first-letter:uppercase text-slate-500">{day(i.start)}<div className="font-semibold text-slate-800">{time(i.start)}</div></div>
              <div className="min-w-0 flex-1">{i.kind === "EVENEMENT" && <span className="mb-0.5 block text-xs font-semibold text-amber-800">Événement</span>}<b className={i.cancelled ? "line-through" : ""}>{i.title}</b>{i.location && <div className="truncate text-xs text-slate-500">{i.location}</div>}{i.description && <div className="text-xs text-amber-700">{i.description.split("\n")[0]}</div>}</div>
            </div>
          ))}
        </section>
      ))}
      {!items.length && <p className="card p-4 text-sm text-slate-500">Rien de prévu pour le moment.</p>}
    </div>
  );
}
