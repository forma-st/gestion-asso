import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { agendaItems, toIcs } from "@/lib/agenda";

/**
 * Flux iCalendar : /api/agenda/public.ics (si l'agenda public est activé) ou /api/agenda/<jeton personnel>.ics.
 * Couvre 2 mois passés et 12 mois à venir.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  const a = await getAsso();
  const from = new Date(Date.now() - 60 * 864e5), to = new Date(Date.now() + 365 * 864e5);
  let name = a.shortName || a.name;
  let items;
  if (token === "public") {
    if (!a.agendaPublic) return new Response("Agenda public désactivé", { status: 404 });
    items = await agendaItems({ kind: "PUBLIC" }, from, to);
  } else {
    if (token.length < 20) return new Response("Introuvable", { status: 404 });
    const u = await db.user.findFirst({ where: { calendarToken: token, active: true } });
    if (!u) return new Response("Lien d'agenda invalide ou renouvelé", { status: 404 });
    name = `${name} · ${u.name.split(" ")[0]}`;
    items = await agendaItems({ kind: "USER", userId: u.id, role: u.role, memberId: u.memberId }, from, to);
  }
  return new Response(toIcs(name, items), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `inline; filename="agenda.ics"`, "Cache-Control": "private, max-age=900" } });
}
