import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date, eur } from "@/lib/format";
import { buildPdf, eurPdf, pdfResponse } from "@/lib/pdf";
import { parseLines } from "@/lib/memberships";

/** Attestation d'adhésion (licence / inscription / CE). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await db.membership.findUnique({ where: { id }, include: { member: { include: { enrollments: { include: { group: true } } } }, season: true, payments: true } });
  if (!m || m.status === "ANNULEE") return new Response("Introuvable", { status: 404 });
  const u = await currentUser();
  if (!(u?.role === "ADMIN" || u?.memberId === m.memberId)) return new Response("Accès refusé", { status: 403 });
  const a = await getAsso();
  const paid = m.payments.filter((p) => p.paidAt).reduce((x, p) => x + p.amount, 0);
  const groups = m.member.enrollments.filter((e) => e.group.seasonId === m.seasonId && e.status === "ACTIF").map((e) => e.group.name);
  const pdf = await buildPdf([
    { t: "title", text: "Attestation d'adhésion" },
    { t: "p", text: `L'association ${a.name} atteste que ${m.member.firstName} ${m.member.lastName}${m.member.birthDate ? `, né(e) le ${date(m.member.birthDate)},` : ""} est adhérent(e) pour la saison ${m.season.label} (du ${date(m.season.start)} au ${date(m.season.end)}).` },
    { t: "table", head: ["Formule", "Montant"], widths: [395, 100], right: [1], rows: [...parseLines(m.lines).map((l) => [l.label, eurPdf(l.price)]), ...(m.discount ? [["Remise", eurPdf(-m.discount)]] : []), ["Total", eurPdf(m.total - m.discount)]] },
    { t: "kv", rows: [["Statut", m.status === "VALIDEE" ? "Adhésion validée" : "En cours de règlement"], ["Déjà réglé", eur(paid)], ...(groups.length ? [["Cours suivis", groups.join(", ")] as [string, string]] : [])] },
    { t: "space", h: 20 },
    { t: "sign", label: `Fait à ${a.city || "…"}, le ${date(new Date())}` },
  ]);
  return pdfResponse(pdf, `adhesion-${m.member.lastName}-${m.season.label}.pdf`);
}
