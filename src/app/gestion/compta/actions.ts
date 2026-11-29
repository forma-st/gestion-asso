"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { CATEGORIES } from "@/lib/ledger";
import { storeFile } from "@/lib/storage";
import { parseStatement, reconcile, reconcileSummary } from "@/lib/bank";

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

/**
 * Import du relevé bancaire (CSV, OFX ou camt.053) et rapprochement automatique :
 * remises de prélèvements, factures réglées par virement, écritures existantes ; le reste est créé « à classer ».
 */
export async function importBank(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choisissez le relevé exporté depuis votre banque (CSV, OFX ou XML camt.053)." };
  const rows = parseStatement(await file.text());
  if (!rows.length) return { error: "Aucune opération reconnue (CSV : colonnes Date, Libellé, Montant ou Débit/Crédit ; ou fichier OFX / camt.053)." };
  const r = await reconcile(rows);
  revalidatePath("/gestion/compta");
  revalidatePath("/gestion/factures");
  return { ok: reconcileSummary(r) };
}

/** Budget prévisionnel d'une saison (un montant par compte). */
export async function saveBudget(seasonId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  for (const c of CATEGORIES) {
    const v = num(f, `b${c.id}`);
    if (v == null || v === 0) { await db.budgetLine.deleteMany({ where: { seasonId, category: c.id } }); continue; }
    const amount = c.type === "D" ? -Math.abs(v) : Math.abs(v);
    await db.budgetLine.upsert({ where: { seasonId_category: { seasonId, category: c.id } }, update: { amount }, create: { seasonId, category: c.id, amount } });
  }
  revalidatePath("/gestion/compta");
  return { ok: "Budget enregistré." };
}

/** Reprend le réalisé de la saison précédente comme base du budget. */
export async function budgetFromPrevious(seasonId: string) {
  await requireAdmin();
  const se = await db.season.findUniqueOrThrow({ where: { id: seasonId } });
  const prev = await db.season.findFirst({ where: { start: { lt: se.start } }, orderBy: { start: "desc" } });
  if (!prev) return;
  const rows = await db.entry.groupBy({ by: ["category"], where: { date: { gte: prev.start, lte: prev.end } }, _sum: { amount: true } });
  for (const r of rows) if (r._sum.amount && CATEGORIES.some((c) => c.id === r.category)) await db.budgetLine.upsert({ where: { seasonId_category: { seasonId, category: r.category } }, update: { amount: Math.round(r._sum.amount) }, create: { seasonId, category: r.category, amount: Math.round(r._sum.amount) } });
  revalidatePath("/gestion/compta");
}
