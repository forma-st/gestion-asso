"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { CATEGORIES } from "@/lib/ledger";
import { storeFile } from "@/lib/storage";

export type Res = { error?: string; ok?: string } | null;

export async function addEntry(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const d = s(f, "date"), label = s(f, "label", 200), amount = num(f, "amount"), category = s(f, "category");
  if (!dayOk(d) || !label || !amount || !category) return { error: "Date, libellé, montant et catégorie requis." };
  const cat = CATEGORIES.find((c) => c.id === category);
  const signed = cat?.type === "D" ? -Math.abs(amount) : Math.abs(amount);
  let receiptUrl: string | null = null;
  const file = f.get("receipt");
  if (file instanceof File && file.size) { try { receiptUrl = await storeFile("justificatifs", file); } catch (e) { return { error: (e as Error).message }; } }
  await db.entry.create({ data: { date: fromParis(d!), label, amount: signed, category, account: s(f, "account") === "CAISSE" ? "CAISSE" : "BANQUE", method: s(f, "method"), reference: s(f, "reference", 80), receiptUrl } });
  revalidatePath("/gestion/compta");
  return { ok: "Écriture ajoutée." };
}

export async function deleteEntry(id: string) {
  await requireAdmin();
  await db.entry.deleteMany({ where: { id, paymentId: null } });
  revalidatePath("/gestion/compta");
}

export async function setCategory(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const category = s(f, "category");
  const e = await db.entry.findUnique({ where: { id } });
  if (!e || !category) return null;
  await db.entry.update({ where: { id }, data: { category, label: s(f, "label", 200) ?? e.label } });
  revalidatePath("/gestion/compta");
  return { ok: "✓" };
}

export async function toggleReconciled(id: string) {
  await requireAdmin();
  const e = await db.entry.findUniqueOrThrow({ where: { id } });
  await db.entry.update({ where: { id }, data: { reconciled: !e.reconciled } });
  revalidatePath("/gestion/compta");
}

export async function saveOpening(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const v = JSON.stringify({ BANQUE: num(f, "BANQUE") ?? 0, CAISSE: num(f, "CAISSE") ?? 0, date: s(f, "date") });
  await db.setting.upsert({ where: { key: "compta.opening" }, update: { value: v }, create: { key: "compta.opening", value: v } });
  revalidatePath("/gestion/compta");
  return { ok: "Soldes d'ouverture enregistrés." };
}

/** Parse un relevé bancaire CSV (export de toutes les banques : date, libellé, montant ou débit/crédit). */
function parseBank(text: string) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (l: string) => { const out: string[] = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; } out.push(cur.trim()); return out; };
  const hi = lines.findIndex((l) => /date/i.test(l));
  const head = split(lines[Math.max(0, hi)]).map((h) => h.toLowerCase());
  const col = (...n: string[]) => head.findIndex((h) => n.some((x) => h.includes(x)));
  const iD = col("date op", "date"), iL = col("libell", "label", "description", "opération"), iM = col("montant", "amount"), iDe = col("débit", "debit"), iCr = col("crédit", "credit");
  const toNum = (v?: string) => { if (!v) return 0; const n = Number(v.replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
  const toDate = (v?: string) => { const m = v?.match(/(\d{2})\/(\d{2})\/(\d{2,4})/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`; const i = v?.match(/(\d{4})-(\d{2})-(\d{2})/); return i ? i[0] : null; };
  return lines.slice(hi + 1).map(split).map((c) => ({ day: toDate(c[iD]), label: (c[iL] ?? "").replace(/\s+/g, " ").slice(0, 200), amount: iM >= 0 ? toNum(c[iM]) : toNum(c[iCr]) - Math.abs(toNum(c[iDe])) })).filter((r) => r.day && r.amount);
}

/**
 * Rapprochement bancaire : chaque ligne du relevé est associée à une écriture existante (même montant, ±7 jours),
 * sinon une écriture « à classer » est créée. Réimporter le même relevé ne crée pas de doublon.
 */
export async function importBank(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choisissez le relevé CSV exporté depuis votre banque." };
  const rows = parseBank(await file.text());
  if (!rows.length) return { error: "Aucune opération reconnue (colonnes Date, Libellé, Montant ou Débit/Crédit)." };
  let matched = 0, created = 0, dup = 0;
  for (const r of rows) {
    const date = fromParis(r.day!);
    const ref = `BANK:${r.day}:${r.amount.toFixed(2)}:${r.label.slice(0, 40)}`;
    if (await db.entry.findFirst({ where: { reference: ref } })) { dup++; continue; }
    const m = await db.entry.findFirst({ where: { account: "BANQUE", reconciled: false, amount: { gte: r.amount - 0.005, lte: r.amount + 0.005 }, date: { gte: new Date(+date - 7 * 864e5), lte: new Date(+date + 7 * 864e5) } }, orderBy: { date: "asc" } });
    if (m) { await db.entry.update({ where: { id: m.id }, data: { reconciled: true } }); matched++; continue; }
    const fees = /frais|commission|cotisation carte|abonnement/i.test(r.label);
    await db.entry.create({ data: { date, label: r.label || "Opération bancaire", amount: r.amount, category: fees && r.amount < 0 ? "627" : r.amount < 0 ? "658" : "758", account: "BANQUE", method: "BANQUE", reference: ref, reconciled: true } });
    created++;
  }
  revalidatePath("/gestion/compta");
  return { ok: `${rows.length} opération(s) lue(s) : ${matched} rapprochée(s), ${created} nouvelle(s) à classer${dup ? `, ${dup} déjà importée(s)` : ""}.` };
}
