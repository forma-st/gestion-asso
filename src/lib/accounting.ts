import { db } from "./db";
import { CATEGORIES } from "./ledger";

/** Compte de résultat simplifié (trésorerie) sur une période. */
export async function incomeStatement(from: Date, to: Date) {
  const rows = await db.entry.groupBy({ by: ["category"], where: { date: { gte: from, lte: to } }, _sum: { amount: true } });
  const val = (id: string) => rows.find((r) => r.category === id)?._sum.amount ?? 0;
  const recettes = CATEGORIES.filter((c) => c.type === "R").map((c) => ({ ...c, amount: val(c.id) })).filter((c) => c.amount);
  const depenses = CATEGORIES.filter((c) => c.type === "D").map((c) => ({ ...c, amount: -val(c.id) })).filter((c) => c.amount);
  const others = rows.filter((r) => !CATEGORIES.some((c) => c.id === r.category));
  const totalR = recettes.reduce((a, c) => a + c.amount, 0) + others.filter((o) => (o._sum.amount ?? 0) > 0).reduce((a, o) => a + (o._sum.amount ?? 0), 0);
  const totalD = depenses.reduce((a, c) => a + c.amount, 0) - others.filter((o) => (o._sum.amount ?? 0) < 0).reduce((a, o) => a + (o._sum.amount ?? 0), 0);
  return { recettes, depenses, totalR, totalD, result: totalR - totalD };
}

/** Soldes de trésorerie (banque, caisse) à une date, à partir des soldes d'ouverture enregistrés. */
export async function balances(at = new Date()) {
  const rows = await db.entry.groupBy({ by: ["account"], where: { date: { lte: at } }, _sum: { amount: true } });
  const open = await db.setting.findUnique({ where: { key: "compta.opening" } });
  const o = open ? (JSON.parse(open.value) as { BANQUE?: number; CAISSE?: number }) : {};
  const v = (k: "BANQUE" | "CAISSE") => (o[k] ?? 0) + (rows.find((r) => r.account === k)?._sum.amount ?? 0);
  return { BANQUE: v("BANQUE"), CAISSE: v("CAISSE") };
}
