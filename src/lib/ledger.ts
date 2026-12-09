import { db } from "./db";

/**
 * Plan comptable associatif simplifié (comptabilité de trésorerie, recettes / dépenses).
 * Les numéros suivent le plan comptable des associations (règlement ANC 2018-06) pour faciliter
 * un éventuel passage à une comptabilité d'engagement.
 */
export const CATEGORIES: { id: string; label: string; type: "R" | "D" }[] = [
  { id: "756", label: "Cotisations des adhérents", type: "R" },
  { id: "706", label: "Prestations de services (cours, stages, interventions)", type: "R" },
  { id: "7541", label: "Dons manuels", type: "R" },
  { id: "74", label: "Subventions (commune, département, ANS…)", type: "R" },
  { id: "7088", label: "Manifestations (Téléthon, buvette, tombola…)", type: "R" },
  { id: "707", label: "Ventes (t-shirts, tapis…)", type: "R" },
  { id: "768", label: "Intérêts, produits financiers", type: "R" },
  { id: "758", label: "Autres recettes", type: "R" },
  { id: "604", label: "Rémunération des intervenants (prestataires)", type: "D" },
  { id: "641", label: "Salaires et charges", type: "D" },
  { id: "613", label: "Locations (salles, matériel)", type: "D" },
  { id: "606", label: "Petit matériel et fournitures (tapis, briques…)", type: "D" },
  { id: "616", label: "Assurances", type: "D" },
  { id: "6281", label: "Affiliations, licences, cotisations fédérales", type: "D" },
  { id: "623", label: "Communication, site, impressions", type: "D" },
  { id: "625", label: "Déplacements, réceptions", type: "D" },
  { id: "626", label: "Frais postaux, téléphone, internet", type: "D" },
  { id: "627", label: "Frais bancaires et de paiement", type: "D" },
  { id: "6238", label: "Manifestations (achats Téléthon, buvette…)", type: "D" },
  { id: "658", label: "Autres dépenses", type: "D" },
];
export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

/** Compte de trésorerie selon le moyen de paiement. */
export const accountOf = (method: string) => (method === "ESPECES" ? "CAISSE" : "BANQUE");

/** Écriture de recette liée à un paiement encaissé (créée ou mise à jour, supprimée si le paiement est annulé). */
export async function syncPaymentEntry(paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { membership: { include: { member: true, season: true } }, registration: { include: { event: true } }, member: true, invoice: { include: { contract: true } } } });
  if (!p) { await db.entry.deleteMany({ where: { paymentId } }); return; }
  if (!p.paidAt) { await db.entry.deleteMany({ where: { paymentId } }); return; }
  const who = p.membership?.member ?? p.member;
  const label = p.registration ? `${p.registration.event.title} — ${p.registration.name}` : p.invoice ? `Facture ${p.invoice.number} — ${p.invoice.clientName}` : `${p.label}${who ? ` — ${who.firstName} ${who.lastName}` : ""}`;
  const category = p.registration ? "7088" : p.membership ? "756" : p.invoice ? (p.invoice.contract?.category ?? "706") : p.giftCardId ? "706" : "758";
  const data = { date: p.paidAt, label: label.slice(0, 200), amount: p.amount, category, account: accountOf(p.method), method: p.method, reference: p.reference, seasonId: p.membership?.seasonId ?? null, invoiceId: p.invoiceId };
  await db.entry.upsert({ where: { paymentId }, update: data, create: { ...data, paymentId } });
}
