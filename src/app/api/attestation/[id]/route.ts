import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date, PAYMENT_METHODS } from "@/lib/format";
import { buildPdf, eurPdf, pdfResponse } from "@/lib/pdf";
import { parseLines } from "@/lib/memberships";

/** Attestation de paiement (CE, mutuelle, employeur) : bureau, l'adhérent lui-même ou lien avec jeton. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.payment.findUnique({ where: { id }, include: { membership: { include: { member: true, season: true } }, registration: { include: { event: true } }, member: true } });
  if (!p || !p.paidAt) return new Response("Introuvable", { status: 404 });
  const u = await currentUser();
  const who = p.membership?.member ?? p.member;
  const token = new URL(req.url).searchParams.get("t");
  if (!(u?.role === "ADMIN" || (u && who && u.memberId === who.id) || (token && token === p.token))) return new Response("Accès refusé", { status: 403 });
  const a = await getAsso();
  const name = who ? `${who.firstName} ${who.lastName}` : p.registration?.name ?? "";
  const object = p.membership ? `adhésion et cotisation saison ${p.membership.season.label} (${parseLines(p.membership.lines).map((l) => l.label).join(", ")})` : p.registration ? `participation à « ${p.registration.event.title} » du ${date(p.registration.event.start)}` : p.label;
  const pdf = await buildPdf([
    { t: "title", text: "Attestation de paiement" },
    { t: "p", text: `N° ${p.receiptNumber ?? p.id.slice(-8).toUpperCase()}`, size: 9, color: [0.4, 0.4, 0.45] },
    { t: "space", h: 10 },
    { t: "p", text: `Je soussigné(e), ${a.treasurer || a.president || "le trésorier"}, ${a.treasurer ? "trésorier(e)" : "représentant"} de l'association ${a.name}, atteste avoir reçu de ${name} la somme de ${eurPdf(p.amount)} au titre de : ${object}.` },
    { t: "kv", rows: [["Date du règlement", date(p.paidAt)], ["Moyen de paiement", `${PAYMENT_METHODS[p.method]}${p.reference ? ` (réf. ${p.reference})` : ""}`], ["Montant", eurPdf(p.amount)]] },
    { t: "p", text: "Cette attestation peut être présentée à un comité d'entreprise, une mutuelle ou un employeur. Elle ne constitue pas un reçu fiscal.", size: 9, color: [0.4, 0.4, 0.45] },
    { t: "space", h: 20 },
    { t: "sign", label: `Fait à ${a.city || "…"}, le ${date(new Date())}` },
  ]);
  return pdfResponse(pdf, `attestation-${p.receiptNumber ?? p.id}.pdf`);
}
