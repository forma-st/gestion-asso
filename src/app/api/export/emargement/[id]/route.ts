import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { WEEKDAYS } from "@/lib/format";
import { buildPdf, pdfResponse } from "@/lib/pdf";

/** Feuille d'émargement papier (secours sans téléphone) : 8 séances à venir. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  const { id } = await params;
  const g = await db.group.findUnique({ where: { id }, include: { season: true, enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: true }, orderBy: { member: { lastName: "asc" } } }, sessions: { where: { start: { gte: new Date(Date.now() - 864e5) }, status: "PREVUE" }, orderBy: { start: "asc" }, take: 8 } } });
  if (!g || !u || (u.role !== "ADMIN" && g.intervenantId !== u.id)) return new Response("Accès refusé", { status: 403 });
  const dd = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(d);
  const pdf = await buildPdf([
    { t: "title", text: `Émargement - ${g.name}` },
    { t: "p", text: `${WEEKDAYS[g.weekday]} ${g.startTime}-${g.endTime} · saison ${g.season.label}`, size: 9 },
    { t: "table", head: ["Adhérent", ...g.sessions.map((s) => dd(s.start))], widths: [175, ...g.sessions.map(() => 40)], rows: [...g.enrollments.map((e) => [`${e.member.lastName} ${e.member.firstName}`, ...g.sessions.map(() => "")]), ...Array.from({ length: 4 }, () => ["", ...g.sessions.map(() => "")])] },
  ]);
  return pdfResponse(pdf, `emargement-${g.name}.pdf`);
}
