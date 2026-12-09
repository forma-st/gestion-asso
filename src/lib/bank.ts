import { randomBytes } from "crypto";
import { db } from "./db";
import { getAsso } from "./association";
import { date, eur, fromParis, parisParts } from "./format";
import { syncPaymentEntry } from "./ledger";
import { markInvoicePaidCore, refreshInvoice } from "./invoices";
import { refreshMembership, nextReceiptNumber } from "./memberships";
import { ibanOk, icsOk, painCreditTransfer, painDirectDebit, type DebitTx } from "./sepa";
import { sendMail } from "./mail";

export type BankRow = { day: string; label: string; amount: number; ref?: string };

// ------------------------------------------------------------------ lecture des relevés

/** CSV exporté de la banque en ligne (date, libellé, montant ou débit / crédit). */
function parseCsv(text: string): BankRow[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (l: string) => { const out: string[] = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; } out.push(cur.trim()); return out; };
  const hi = lines.findIndex((l) => /date/i.test(l));
  const head = split(lines[Math.max(0, hi)]).map((h) => h.toLowerCase());
  const col = (...n: string[]) => head.findIndex((h) => n.some((x) => h.includes(x)));
  const iD = col("date op", "date"), iL = col("libell", "label", "description", "opération"), iM = col("montant", "amount"), iDe = col("débit", "debit"), iCr = col("crédit", "credit");
  const toNum = (v?: string) => { if (!v) return 0; const n = Number(v.replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
  const toDate = (v?: string) => { const m = v?.match(/(\d{2})\/(\d{2})\/(\d{2,4})/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`; const i = v?.match(/(\d{4})-(\d{2})-(\d{2})/); return i ? i[0] : null; };
  return lines.slice(hi + 1).map(split).map((c) => ({ day: toDate(c[iD]) ?? "", label: (c[iL] ?? "").replace(/\s+/g, " ").slice(0, 200), amount: iM >= 0 ? toNum(c[iM]) : toNum(c[iCr]) - Math.abs(toNum(c[iDe])) })).filter((r) => r.day && r.amount);
}

/** Relevé ISO 20022 camt.053 (proposé par la plupart des banques en « relevé électronique »). */
function parseCamt(xml: string): BankRow[] {
  const val = (s: string, t: string) => s.match(new RegExp(`<(?:\\w+:)?${t}[^>]*>([^<]*)</(?:\\w+:)?${t}>`))?.[1]?.trim();
  return [...xml.matchAll(/<(?:\w+:)?Ntry>([\s\S]*?)<\/(?:\w+:)?Ntry>/g)].map(([, e]) => {
    const amount = Number(val(e, "Amt") ?? 0) * (val(e, "CdtDbtInd") === "DBIT" ? -1 : 1);
    const dt = e.match(/<(?:\w+:)?BookgDt>[\s\S]*?<(?:\w+:)?(?:Dt|DtTm)>(\d{4}-\d{2}-\d{2})/)?.[1] ?? "";
    const label = [val(e, "Nm"), val(e, "Ustrd"), val(e, "AddtlNtryInf")].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 200);
    const ref = val(e, "AcctSvcrRef") ?? val(e, "NtryRef");
    return { day: dt, label, amount, ref: ref ? `CAMT:${ref}` : undefined };
  }).filter((r) => r.day && r.amount);
}

/** Relevé OFX / QFX (Money, Quicken, la plupart des banques françaises). */
function parseOfx(text: string): BankRow[] {
  const val = (s: string, t: string) => s.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1]?.trim();
  return [...text.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>))/gi)].map(([, t]) => {
    const d = val(t, "DTPOSTED") ?? "";
    const fit = val(t, "FITID");
    return { day: d.length >= 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : "", label: [val(t, "NAME"), val(t, "MEMO")].filter(Boolean).join(" ").slice(0, 200), amount: Number((val(t, "TRNAMT") ?? "0").replace(",", ".")), ref: fit ? `OFX:${fit}` : undefined };
  }).filter((r) => r.day && r.amount);
}

export function parseStatement(text: string): BankRow[] {
  const t = text.trimStart();
  if (t.startsWith("<?xml") || /<(\w+:)?BkToCstmrStmt/.test(t)) return parseCamt(t);
  if (/<OFX>|OFXHEADER/i.test(t)) return parseOfx(t);
  return parseCsv(text);
}

// ------------------------------------------------------------------ rapprochement

/**
 * Rapprochement : pour chaque opération du relevé (sans doublon) on cherche, dans l'ordre,
 * 1. une remise de prélèvements préparée du même montant (crédit global) → exécutée ;
 * 2. une facture émise dont le numéro figure dans le libellé, ou d'un montant identique et unique → payée ;
 * 3. une écriture existante non rapprochée (même montant, ±7 jours) ;
 * sinon une écriture « à classer » est créée.
 */
export async function reconcile(rows: BankRow[]) {
  let matched = 0, created = 0, dup = 0, invoices = 0, batches = 0;
  for (const r of rows) {
    const date0 = fromParis(r.day);
    const ref = r.ref ?? `BANK:${r.day}:${r.amount.toFixed(2)}:${r.label.slice(0, 40)}`;
    if (await db.entry.findFirst({ where: { OR: [{ bankRef: ref }, { reference: ref }] } })) { dup++; continue; }
    const near = { gte: new Date(+date0 - 10 * 864e5), lte: new Date(+date0 + 10 * 864e5) };
    if (r.amount > 0) {
      const batch = await db.bankBatch.findFirst({ where: { kind: "DEBIT", status: "PREPAREE", total: { gte: r.amount - 0.005, lte: r.amount + 0.005 }, executionDate: near } });
      if (batch) { await executeBatch(batch.id, date0, ref); batches++; continue; }
      const num = r.label.match(/FAC-\d{4}-\d{3,}/i)?.[0]?.toUpperCase();
      const byNum = num ? await db.invoice.findFirst({ where: { number: num, status: "EMISE", kind: "FACTURE" } }) : null;
      const sameAmount = byNum ? [] : await db.invoice.findMany({ where: { status: "EMISE", kind: "FACTURE", total: { gte: r.amount - 0.005, lte: r.amount + 0.005 }, paymentMethod: { not: "PRELEVEMENT" } }, take: 2 });
      const inv = byNum && Math.abs(byNum.total - r.amount) < 0.01 ? byNum : sameAmount.length === 1 ? sameAmount[0] : null;
      if (inv) { await markInvoicePaidCore(inv.id, "VIREMENT", date0, undefined, { reconciled: true, reference: ref, bankRef: ref }); invoices++; continue; }
    }
    if (r.amount < 0) {
      const tb = await db.bankBatch.findFirst({ where: { kind: "TRANSFER", status: "PREPAREE", total: { gte: -r.amount - 0.005, lte: -r.amount + 0.005 }, executionDate: near } });
      if (tb) { await executeBatch(tb.id, date0, ref); batches++; continue; }
    }
    const m = await db.entry.findFirst({ where: { account: "BANQUE", reconciled: false, amount: { gte: r.amount - 0.005, lte: r.amount + 0.005 }, date: { gte: new Date(+date0 - 7 * 864e5), lte: new Date(+date0 + 7 * 864e5) } }, orderBy: { date: "asc" } });
    if (m) { await db.entry.update({ where: { id: m.id }, data: { reconciled: true, bankRef: ref } }); matched++; continue; }
    const fees = /frais|commission|cotisation carte|abonnement/i.test(r.label);
    await db.entry.create({ data: { date: date0, label: r.label || "Opération bancaire", amount: r.amount, category: fees && r.amount < 0 ? "627" : r.amount < 0 ? "658" : "758", account: "BANQUE", method: "BANQUE", reference: ref, bankRef: ref, reconciled: true } });
    created++;
  }
  return { read: rows.length, matched, created, dup, invoices, batches };
}

export const reconcileSummary = (r: Awaited<ReturnType<typeof reconcile>>) =>
  `${r.read} opération(s) lue(s) : ${r.matched} rapprochée(s)${r.invoices ? `, ${r.invoices} facture(s) payée(s)` : ""}${r.batches ? `, ${r.batches} remise(s) de prélèvements créditée(s)` : ""}, ${r.created} nouvelle(s) à classer${r.dup ? `, ${r.dup} déjà importée(s)` : ""}.`;

// ------------------------------------------------------------------ Qonto (API)

export const qontoConfigured = () => Boolean(process.env.QONTO_LOGIN && process.env.QONTO_SECRET_KEY);

/** Synchronisation des opérations du compte Qonto (clé API : Intégrations et partenariats › Clé API). */
export async function qontoSync() {
  if (!qontoConfigured()) return { error: "QONTO_LOGIN et QONTO_SECRET_KEY ne sont pas définis." };
  const base = process.env.QONTO_SANDBOX ? "https://thirdparty-sandbox.staging.qonto.co" : "https://thirdparty.qonto.com";
  const headers: Record<string, string> = { Authorization: `${process.env.QONTO_LOGIN}:${process.env.QONTO_SECRET_KEY}`, Accept: "application/json" };
  if (process.env.QONTO_SANDBOX) headers["X-Qonto-Staging-Token"] = process.env.QONTO_SANDBOX;
  const get = async (path: string) => { const res = await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(15000) }); if (!res.ok) throw new Error(`Qonto ${res.status} : ${(await res.text()).slice(0, 200)}`); return res.json(); };
  try {
    const org = (await get("/v2/organization")) as { organization: { bank_accounts: { id: string; iban: string }[] } };
    const want = process.env.QONTO_IBAN?.replace(/\s/g, "");
    const acc = org.organization.bank_accounts.find((b) => !want || b.iban === want) ?? org.organization.bank_accounts[0];
    if (!acc) return { error: "Aucun compte bancaire sur cette organisation Qonto." };
    const last = await db.setting.findUnique({ where: { key: "bank.qonto.lastSync" } });
    const since = last ? new Date(+new Date(last.value) - 3 * 864e5) : new Date(Date.now() - 90 * 864e5);
    const rows: BankRow[] = [];
    for (let page = 1; page && page <= 50;) {
      const j = (await get(`/v2/transactions?bank_account_id=${acc.id}&status[]=completed&settled_at_from=${since.toISOString()}&sort_by=settled_at:asc&per_page=100&page=${page}`)) as { transactions: { transaction_id: string; amount: number; side: string; label: string; reference: string | null; settled_at: string }[]; meta: { next_page: number | null } };
      for (const t of j.transactions) rows.push({ day: parisParts(new Date(t.settled_at)).key, label: [t.label, t.reference].filter(Boolean).join(" ").slice(0, 200), amount: (t.side === "debit" ? -1 : 1) * Math.abs(t.amount), ref: `QONTO:${t.transaction_id}` });
      page = j.meta.next_page ?? 0;
    }
    const r = await reconcile(rows);
    await db.setting.upsert({ where: { key: "bank.qonto.lastSync" }, update: { value: new Date().toISOString() }, create: { key: "bank.qonto.lastSync", value: new Date().toISOString() } });
    return { ok: reconcileSummary(r), result: r };
  } catch (e) { return { error: (e as Error).message }; }
}

// ------------------------------------------------------------------ prélèvements SEPA

/** Échéances à prélever : prélèvement SEPA, non payées, pas encore dans une remise. */
export function pendingDebits(until: Date) {
  return db.payment.findMany({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, rejectedAt: null, OR: [{ dueDate: null }, { dueDate: { lte: until } }] }, include: { mandate: true, member: true, membership: { include: { member: true } }, invoice: true }, orderBy: { dueDate: "asc" } });
}

/** Mandat applicable à une échéance (celui de l'échéance, sinon le dernier mandat actif du payeur). */
async function mandateFor(p: Awaited<ReturnType<typeof pendingDebits>>[number]) {
  if (p.mandate?.status === "ACTIF") return p.mandate;
  const memberId = p.memberId ?? p.membership?.memberId ?? p.invoice?.memberId;
  const clientId = p.invoice?.clientId;
  if (!memberId && !clientId) return null;
  return db.sepaMandate.findFirst({ where: { status: "ACTIF", OR: [...(memberId ? [{ memberId }] : []), ...(clientId ? [{ clientId }] : [])] }, orderBy: { signedAt: "desc" } });
}

/** Prépare une remise de prélèvements (fichier pain.008) et prévient chaque débiteur (prénotification). */
export async function createDebitBatch(paymentIds: string[], executionDate: Date) {
  const a = await getAsso();
  if (!icsOk(a.sepaIcs)) return { error: "Renseignez l'identifiant créancier SEPA (ICS) dans Réglages › Association." };
  if (!a.iban || !ibanOk(a.iban)) return { error: "IBAN de l'association manquant ou invalide (Réglages › Association)." };
  const list = (await pendingDebits(new Date(+executionDate + 400 * 864e5))).filter((p) => paymentIds.includes(p.id));
  const txs: { paymentId: string; mandateId: string; amount: number; label: string; email: string | null; rum: string; iban: string }[] = [];
  const skipped: string[] = [];
  for (const p of list) {
    const m = await mandateFor(p);
    if (!m) { skipped.push(p.label); continue; }
    txs.push({ paymentId: p.id, mandateId: m.id, amount: p.amount, rum: m.rum, iban: m.iban, label: p.invoice?.number ?? p.label, email: p.member?.email ?? p.membership?.member.email ?? p.invoice?.clientEmail ?? null });
  }
  if (!txs.length) return { error: skipped.length ? `Aucun mandat actif pour : ${skipped.join(", ")}.` : "Aucune échéance sélectionnée." };
  const msgId = `PRLV-${parisParts(new Date()).key.replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const total = Math.round(txs.reduce((s, t) => s + t.amount, 0) * 100) / 100;
  const debtors = new Set(txs.map((t) => t.mandateId));
  const batch = await db.bankBatch.create({ data: { kind: "DEBIT", msgId, executionDate, total, count: debtors.size, format: "pain.008.001.08" } });
  for (const t of txs) await db.payment.update({ where: { id: t.paymentId }, data: { batchId: batch.id, mandateId: t.mandateId, dueDate: executionDate } });
  // prénotification : un message par débiteur (échéances regroupées)
  for (const mid of debtors) {
    const list = txs.filter((t) => t.mandateId === mid), t = list[0];
    const sum = Math.round(list.reduce((x, y) => x + y.amount, 0) * 100) / 100;
    if (t.email) await sendMail({ to: t.email, subject: `${a.name} : prélèvement SEPA du ${date(executionDate)}`, text: `Bonjour,\n\nNous vous informons qu'un prélèvement SEPA de ${eur(sum)} sera présenté sur votre compte (${t.iban.slice(0, 4)}…${t.iban.slice(-4)}) le ${date(executionDate)} ou dans les jours suivants.\n\nObjet : ${list.map((x) => `${x.label} (${eur(x.amount)})`).join(", ")}\nRéférence du mandat (RUM) : ${t.rum}\nIdentifiant créancier SEPA (ICS) : ${a.sepaIcs}\n\nBien cordialement,\n${a.treasurer || a.name}` });
  }
  return { ok: `Remise préparée : ${debtors.size} prélèvement(s), ${eur(total)}.${skipped.length ? ` Sans mandat (non inclus) : ${skipped.join(", ")}.` : ""}`, batchId: batch.id };
}

/** Fichier XML d'une remise (à téléverser dans la banque en ligne). */
export async function batchXml(batchId: string) {
  const a = await getAsso();
  const b = await db.bankBatch.findUniqueOrThrow({ where: { id: batchId }, include: { payments: { include: { mandate: true, invoice: true } }, transfers: true } });
  if (b.kind === "TRANSFER") return painCreditTransfer(b.msgId, { name: a.name, iban: a.iban, bic: a.bic }, b.executionDate, b.transfers.map((t) => ({ endToEndId: t.id, amount: t.amount, name: t.beneficiary, iban: t.iban, bic: t.bic, label: t.label })));
  // une seule opération par mandat et par remise (plusieurs échéances regroupées) : évite FRST + RCUR le même jour
  const byMandate = new Map<string, typeof b.payments>();
  for (const p of b.payments.filter((x) => x.mandate && !x.rejectedAt)) byMandate.set(p.mandateId!, [...(byMandate.get(p.mandateId!) ?? []), p]);
  const txs: DebitTx[] = [];
  for (const [mid, list] of byMandate) {
    const m = list[0].mandate!;
    const earlier = await db.payment.count({ where: { mandateId: mid, rejectedAt: null, batch: { createdAt: { lt: b.createdAt }, status: { not: "ANNULEE" } } } });
    const seq = !m.recurrent ? "OOFF" : (m.firstDoneAt && m.firstDoneAt < b.createdAt) || earlier > 0 ? "RCUR" : "FRST";
    txs.push({ endToEndId: list[0].id, amount: Math.round(list.reduce((x, p) => x + p.amount, 0) * 100) / 100, rum: m.rum, signedAt: m.signedAt, debtorName: m.debtorName, iban: m.iban, bic: m.bic, label: `${a.shortName || a.name} ${list.map((p) => p.invoice?.number ?? p.label).join(" ")}`, sequence: seq });
  }
  return painDirectDebit(b.msgId, { name: a.name, iban: a.iban, bic: a.bic, ics: a.sepaIcs }, b.executionDate, txs);
}

/** Remise exécutée (crédit vu sur le relevé) : échéances payées, comptabilité, adhésions et factures à jour. */
export async function executeBatch(batchId: string, when = new Date(), bankRef?: string) {
  const b = await db.bankBatch.findUniqueOrThrow({ where: { id: batchId }, include: { payments: true, transfers: true } });
  if (b.status !== "PREPAREE") return;
  await db.bankBatch.update({ where: { id: b.id }, data: { status: "EXECUTEE", executedAt: when } });
  if (b.kind === "DEBIT") {
    for (const p of b.payments.filter((x) => !x.rejectedAt)) {
      await db.payment.update({ where: { id: p.id }, data: { paidAt: when, receiptNumber: p.receiptNumber ?? await nextReceiptNumber() } });
      await syncPaymentEntry(p.id);
      // la ligne unique du relevé (crédit global de la remise) est rapprochée de chaque recette ventilée
      if (bankRef) await db.entry.updateMany({ where: { paymentId: p.id }, data: { reconciled: true, reference: bankRef, bankRef } });
      if (p.mandateId) await db.sepaMandate.updateMany({ where: { id: p.mandateId, firstDoneAt: null }, data: { firstDoneAt: when } });
      if (p.membershipId) await refreshMembership(p.membershipId);
      if (p.invoiceId) await refreshInvoice(p.invoiceId);
    }
  } else {
    for (const t of b.transfers) {
      const e = await db.entry.create({ data: { date: when, label: `${t.label} — ${t.beneficiary}`.slice(0, 200), amount: -Math.abs(t.amount), category: t.category, account: "BANQUE", method: "VIREMENT", reference: bankRef ?? b.msgId, bankRef, reconciled: !!bankRef } });
      await db.bankTransfer.update({ where: { id: t.id }, data: { status: "PAYE", entryId: e.id } });
    }
  }
}

/** Prélèvement rejeté ou contesté : l'échéance repasse « à régler » et la recette est retirée. */
export async function rejectDebit(paymentId: string, reason: string) {
  const p = await db.payment.update({ where: { id: paymentId }, data: { rejectedAt: new Date(), rejectReason: reason, paidAt: null } });
  await syncPaymentEntry(p.id);
  if (p.membershipId) await refreshMembership(p.membershipId);
  if (p.invoiceId) await db.invoice.updateMany({ where: { id: p.invoiceId, status: "PAYEE" }, data: { status: "EMISE", paidAt: null } });
  return p;
}

/** Virements groupés (pain.001) : intervenants, remboursements de frais, fournisseurs. */
export async function createTransferBatch(ids: string[], executionDate: Date) {
  const a = await getAsso();
  if (!a.iban || !ibanOk(a.iban)) return { error: "IBAN de l'association manquant ou invalide (Réglages › Association)." };
  const list = await db.bankTransfer.findMany({ where: { id: { in: ids }, status: "A_PAYER" } });
  if (!list.length) return { error: "Aucun virement sélectionné." };
  const total = Math.round(list.reduce((s, t) => s + t.amount, 0) * 100) / 100;
  const msgId = `VIR-${parisParts(new Date()).key.replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const b = await db.bankBatch.create({ data: { kind: "TRANSFER", msgId, executionDate, total, count: list.length, format: "pain.001.001.09" } });
  await db.bankTransfer.updateMany({ where: { id: { in: list.map((t) => t.id) } }, data: { status: "PREPARE", batchId: b.id } });
  return { ok: `Ordre de virements préparé : ${list.length} virement(s), ${eur(total)}.`, batchId: b.id };
}
