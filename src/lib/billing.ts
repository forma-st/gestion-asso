import type { BillingContract, Client, Group, Member } from "@prisma/client";
import { db } from "./db";
import { fromParis, parisParts, time } from "./format";
import { clientSnapshot, issueInvoiceCore, sendInvoiceMail } from "./invoices";
import type { InvLine } from "./facturx";

/**
 * Facturation récurrente : chaque mois, un cours régulier est facturé automatiquement
 * - à un client (mairie, centre social, entreprise…) qui accueille un cours de l'association ;
 * - ou à un adhérent qui paie ses cours au mois (souvent par prélèvement SEPA).
 * Modes : SEANCE (séances réellement tenues, hors annulations), PRESENCE (présences pointées), FORFAIT (montant fixe).
 */
export const MODES: Record<string, string> = { SEANCE: "Par séance tenue", PRESENCE: "Par présence pointée", FORFAIT: "Forfait mensuel" };

type Contract = BillingContract & { client: Client | null; member: Member | null; group: Group | null };

/** « 2026-11 » → bornes du mois à l'heure de Paris. */
export function periodBounds(period: string) {
  const [y, m] = period.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: fromParis(`${period}-01`), to: fromParis(`${next}-01`) };
}
export const periodOf = (d: Date) => { const p = parisParts(d); return `${p.y}-${String(p.m).padStart(2, "0")}`; };
export function previousPeriod(d = new Date()) { const p = parisParts(d); return p.m === 1 ? `${p.y - 1}-12` : `${p.y}-${String(p.m - 1).padStart(2, "0")}`; }
export const monthLabel = (period: string) => { const [y, m] = period.split("-").map(Number); return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15))); };
const dm = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }).format(d);

/** Lignes de facture d'un contrat pour un mois (sans rien écrire). */
export async function contractLines(c: Contract, period: string) {
  const { from, to } = periodBounds(period);
  const start = c.startDate > from ? c.startDate : from;
  const end = c.endDate && c.endDate < to ? c.endDate : to;
  const lines: InvLine[] = [];
  const notes: string[] = [];
  if (end <= start) return { lines, notes, total: 0 };
  const label = c.group?.name ?? c.label;
  if (c.mode === "FORFAIT") {
    lines.push({ label: `${c.label} — forfait ${monthLabel(period)}`, quantity: 1, unitPrice: c.unitPrice });
  } else if (c.mode === "SEANCE") {
    if (!c.groupId) return { lines, notes: ["Aucun cours rattaché au contrat."], total: 0 };
    const sessions = await db.session.findMany({ where: { groupId: c.groupId, start: { gte: start, lt: end } }, orderBy: { start: "asc" } });
    const held = sessions.filter((s) => s.status !== "ANNULEE" && s.start <= new Date());
    const cancelled = sessions.filter((s) => s.status === "ANNULEE");
    if (held.length) lines.push({ label: `${label} : séances des ${held.map((s) => dm(s.start)).join(", ")} (${time(held[0].start)})`.slice(0, 300), quantity: held.length, unitPrice: c.unitPrice });
    if (cancelled.length) notes.push(`Séance(s) annulée(s), non facturée(s) : ${cancelled.map((s) => dm(s.start)).join(", ")}`);
  } else {
    // PRESENCE : présences de l'adhérent (contrat adhérent) ou de tout le groupe (contrat client)
    const where = { present: true, session: { start: { gte: start, lt: end }, status: "PREVUE", ...(c.groupId ? { groupId: c.groupId } : {}) }, ...(c.memberId ? { memberId: c.memberId } : {}) };
    const att = await db.attendance.findMany({ where, include: { session: true } });
    const days = [...new Set(att.map((x) => dm(x.session.start)))];
    if (att.length) lines.push({ label: `${label} : ${c.memberId ? "présences" : "participants pointés"} (${days.join(", ")})`.slice(0, 300), quantity: att.length, unitPrice: c.unitPrice });
  }
  const total = Math.round(lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0) * 100) / 100;
  return { lines, notes, total };
}

/** Facture le mois d'un contrat (une seule facture par contrat et par mois). */
export async function billContract(contractId: string, period: string, opts: { force?: boolean; rebill?: boolean } = {}) {
  const c = await db.billingContract.findUniqueOrThrow({ where: { id: contractId }, include: { client: true, member: true, group: true } });
  const existing = await db.invoice.findFirst({ where: { contractId, period, ...(opts.rebill ? { status: { not: "ANNULEE" } } : {}) } });
  if (existing) return { invoice: existing, created: false, reason: existing.status === "ANNULEE" ? "facture annulée par un avoir" : "déjà facturé" };
  const { lines, notes, total } = await contractLines(c, period);
  if (!lines.length || total <= 0) return { invoice: null, created: false, reason: notes[0] ?? "rien à facturer" };
  const who = c.clientId ? await clientSnapshot(c.clientId) : c.member ? {
    memberId: c.member.id, clientName: `${c.member.firstName} ${c.member.lastName}`, clientKind: "PARTICULIER", clientEmail: c.member.email,
    clientAddress: c.member.address, clientPostalCode: c.member.postalCode, clientCity: c.member.city,
  } : null;
  if (!who) return { invoice: null, created: false, reason: "contrat sans client ni adhérent" };
  const inv = await db.invoice.create({ data: {
    ...who, kind: "FACTURE", contractId: c.id, period, label: `${c.label} — ${monthLabel(period)}`, lines: JSON.stringify(lines), total,
    paymentMethod: c.paymentMethod, notes: [c.notes, ...notes].filter(Boolean).join("\n") || null,
  } });
  let invoice = inv;
  if (c.autoIssue || opts.force) {
    invoice = await issueInvoiceCore(inv.id);
    if (c.autoSend && invoice.clientEmail) { await sendInvoiceMail(invoice.id); invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } }); }
  }
  return { invoice, created: true, reason: null };
}

/** Tâche quotidienne : le jour prévu de chaque mois, facture le mois écoulé de tous les contrats actifs. */
export async function runMonthlyBilling(now = new Date()) {
  const day = parisParts(now).d;
  const period = previousPeriod(now);
  const { from, to } = periodBounds(period);
  const contracts = await db.billingContract.findMany({ where: { active: true, billingDay: { lte: day }, startDate: { lt: to }, OR: [{ endDate: null }, { endDate: { gte: from } }] } });
  let created = 0;
  for (const c of contracts) if ((await billContract(c.id, period)).created) created++;
  return created;
}
