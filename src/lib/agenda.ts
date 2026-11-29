import { randomBytes } from "crypto";
import { db } from "./db";
import { getAsso } from "./association";
import { baseUrl } from "./urls";

/**
 * Agenda partagé : séances de cours et événements, au format iCalendar (.ics).
 * Chaque compte a un lien d'abonnement personnel (téléphone, Google Agenda, Outlook) qui se met à jour tout seul.
 */
export type AgendaItem = { id: string; title: string; start: Date; end: Date; location?: string | null; description?: string | null; cancelled?: boolean; url?: string; color?: string; kind: "COURS" | "EVENEMENT" };
export type Audience = { kind: "PUBLIC" } | { kind: "USER"; userId: string; role: string; memberId: string | null };

/** Éléments visibles par un public donné entre deux dates. */
export async function agendaItems(aud: Audience, from: Date, to: Date): Promise<AgendaItem[]> {
  const a = await getAsso();
  let groupFilter: object = { publicVisible: true };
  let eventFilter: object = { publicVisible: true };
  if (aud.kind === "USER") {
    if (aud.role === "ADMIN") { groupFilter = {}; eventFilter = {}; }
    else if (aud.role === "INTERVENANT") { groupFilter = { intervenantId: aud.userId }; eventFilter = { OR: [{ publicVisible: true }, { membersVisible: true }] }; }
    else {
      const enr = aud.memberId ? await db.enrollment.findMany({ where: { memberId: aud.memberId, status: { in: ["ACTIF", "ESSAI"] } }, select: { groupId: true } }) : [];
      groupFilter = a.agendaMembersAll ? { OR: [{ publicVisible: true }, { id: { in: enr.map((e) => e.groupId) } }] } : { id: { in: enr.map((e) => e.groupId) } };
      eventFilter = { OR: [{ publicVisible: true }, { membersVisible: true }] };
    }
  }
  const [sessions, events] = await Promise.all([
    db.session.findMany({ where: { start: { gte: from, lt: to }, groupId: { not: null }, group: { active: true, ...groupFilter } }, include: { group: { include: { facility: true, intervenant: { select: { name: true } } } } }, orderBy: { start: "asc" } }),
    db.event.findMany({ where: { start: { lt: to }, end: { gte: from }, ...eventFilter }, orderBy: { start: "asc" } }),
  ]);
  return [
    ...sessions.map((s) => ({
      id: `s-${s.id}`, kind: "COURS" as const, title: `${s.group!.name}${s.status === "ANNULEE" ? " (annulé)" : ""}`, start: s.start, end: s.end, cancelled: s.status === "ANNULEE", color: s.group!.color,
      location: [s.group!.facility?.name, s.group!.facility?.address, s.group!.facility?.city].filter(Boolean).join(", ") || null,
      description: [s.replacement ? `Cours assuré par ${s.replacement}` : s.group!.intervenant ? `Avec ${s.group!.intervenant.name}` : "", s.note && s.note !== "Annulée" ? s.note : ""].filter(Boolean).join("\n") || null,
      url: `${baseUrl()}/espace`,
    })),
    ...events.map((e) => ({ id: `e-${e.id}`, kind: "EVENEMENT" as const, title: e.title, start: e.start, end: e.end, location: e.location, description: e.description, url: e.publicVisible ? `${baseUrl()}/evenements/${e.id}` : `${baseUrl()}/espace` })),
  ].sort((x, y) => +x.start - +y.start);
}

const icsText = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Lignes de 75 octets maximum (RFC 5545), repliées par un espace. */
function fold(line: string) {
  const out: string[] = []; let cur = "";
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch; }
  out.push(cur);
  return out.join("\r\n ");
}

export function toIcs(name: string, items: AgendaItem[]) {
  const host = new URL(baseUrl()).host;
  const now = icsDate(new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gestion d'association//Agenda//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${icsText(name)}`, "X-WR-TIMEZONE:Europe/Paris", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  for (const i of items) {
    lines.push("BEGIN:VEVENT", `UID:${i.id}@${host}`, `DTSTAMP:${now}`, `DTSTART:${icsDate(i.start)}`, `DTEND:${icsDate(i.end)}`, `SUMMARY:${icsText(i.title)}`);
    if (i.location) lines.push(`LOCATION:${icsText(i.location)}`);
    if (i.description) lines.push(`DESCRIPTION:${icsText(i.description)}`);
    if (i.url) lines.push(`URL:${i.url}`);
    lines.push(`STATUS:${i.cancelled ? "CANCELLED" : "CONFIRMED"}`, `CATEGORIES:${i.kind === "COURS" ? "Cours" : "Événement"}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Lien d'abonnement personnel (créé à la première demande). */
export async function calendarTokenFor(userId: string, renew = false) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { calendarToken: true } });
  if (u.calendarToken && !renew) return u.calendarToken;
  const token = randomBytes(18).toString("base64url");
  await db.user.update({ where: { id: userId }, data: { calendarToken: token } });
  return token;
}

/** Liens pour s'abonner : application Agenda du téléphone (webcal), Google Agenda, téléchargement. */
export function subscribeLinks(token: string) {
  const https = `${baseUrl()}/api/agenda/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return { https, webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`, outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=Agenda` };
}
