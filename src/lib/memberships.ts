import { randomBytes } from "crypto";
import { db } from "./db";
import { syncPaymentEntry } from "./ledger";
import { syncCards } from "./cards";

export type Line = { formulaId: string | null; label: string; price: number };
export const parseLines = (s: string): Line[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; } };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Lignes et total d'une adhésion à partir des tarifs choisis (le serveur fait foi sur les prix). */
export async function linesFor(seasonId: string, formulaIds: string[], extra: Line[] = []) {
  const fs = await db.formula.findMany({ where: { seasonId, id: { in: formulaIds }, active: true } });
  const lines: Line[] = [...fs.map((f) => ({ formulaId: f.id, label: f.label, price: f.price })), ...extra];
  return { lines, total: r2(lines.reduce((a, l) => a + l.price, 0)) };
}

/** Total encaissé d'une adhésion. */
export async function paidOf(membershipId: string) {
  const a = await db.payment.aggregate({ where: { membershipId, paidAt: { not: null } }, _sum: { amount: true } });
  return r2(a._sum.amount ?? 0);
}

/** Adhésion validée dès que le reste à payer est nul (ou en attente sinon). Inscrit l'adhérent à ses cours. */
export async function refreshMembership(membershipId: string) {
  const m = await db.membership.findUnique({ where: { id: membershipId } });
  if (m) await syncCards(membershipId); // cartes de séances de l'adhésion
  if (!m || m.status === "ANNULEE" || m.status === "PREINSCRIPTION") return m;
  const paid = await paidOf(membershipId);
  const due = r2(m.total - m.discount);
  // les chèques remis (même à encaisser plus tard) et les échéances de prélèvement sous mandat valent paiement complet pour valider l'adhésion
  const promised = await db.payment.aggregate({ where: { membershipId, paidAt: null, rejectedAt: null, method: { in: ["CHEQUE", "CHEQUES_VACANCES", "PASS_SPORT", "PRELEVEMENT"] } }, _sum: { amount: true } });
  const ok = paid + (promised._sum.amount ?? 0) >= due - 0.01;
  const status = ok ? "VALIDEE" : "EN_ATTENTE";
  if (status !== m.status) await db.membership.update({ where: { id: m.id }, data: { status, validatedAt: ok ? new Date() : null } });
  return { ...m, status };
}

/** Numéro d'attestation de paiement (suite continue par année). */
export async function nextReceiptNumber() {
  const y = new Date().getFullYear();
  const prefix = `ATT-${y}-`;
  const last = await db.payment.findFirst({ where: { receiptNumber: { startsWith: prefix } }, orderBy: { receiptNumber: "desc" }, select: { receiptNumber: true } });
  return `${prefix}${String((last?.receiptNumber ? Number(last.receiptNumber.slice(prefix.length)) || 0 : 0) + 1).padStart(4, "0")}`;
}

/** Enregistre un paiement (ou une échéance) et met à jour l'adhésion et la comptabilité. */
export async function addPayment(p: { membershipId?: string | null; registrationId?: string | null; memberId?: string | null; label: string; amount: number; method: string; reference?: string | null; paidAt?: Date | null; dueDate?: Date | null; externalRef?: string | null }) {
  const pay = await db.payment.create({ data: { ...p, token: randomBytes(18).toString("base64url") } });
  if (pay.paidAt) { await db.payment.update({ where: { id: pay.id }, data: { receiptNumber: await nextReceiptNumber() } }); await syncPaymentEntry(pay.id); }
  if (pay.membershipId) await refreshMembership(pay.membershipId);
  return pay;
}

/** Saisie d'un règlement en plusieurs fois (ex. 3 chèques encaissés en octobre, janvier, avril). */
export function splitInstallments(total: number, count: number, first: Date, monthly = false) {
  const n = Math.max(1, Math.min(10, Math.round(count)));
  const base = Math.floor((total / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(first); d.setMonth(d.getMonth() + i * (monthly ? 1 : 3));
    return { amount: i === n - 1 ? r2(total - base * (n - 1)) : base, due: d };
  });
}
