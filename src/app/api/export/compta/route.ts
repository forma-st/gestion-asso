import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { date, fromParis } from "@/lib/format";
import { categoryLabel } from "@/lib/ledger";

/** Export du journal (CSV pour Excel / expert-comptable / commissaire aux comptes). */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const p = new URL(req.url).searchParams.get("p") ?? "";
  const season = p.startsWith("Y") ? null : await db.season.findUnique({ where: { id: p } });
  const yy = p.startsWith("Y") ? p.slice(1) : null;
  const from = season?.start ?? fromParis(`${yy ?? new Date().getFullYear()}-01-01`), to = season?.end ?? fromParis(`${yy ?? new Date().getFullYear()}-12-31`, "23:59");
  const rows = await db.entry.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: "asc" } });
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const n = (x: number) => x.toFixed(2).replace(".", ",");
  const csv = "﻿" + [["Date", "Pièce", "Libellé", "Compte", "Catégorie", "Intitulé", "Recette", "Dépense", "Trésorerie", "Moyen", "Rapproché"], ...rows.map((e, i) => [date(e.date), `${i + 1}`, e.label, e.category, e.category, categoryLabel(e.category), e.amount > 0 ? n(e.amount) : "", e.amount < 0 ? n(-e.amount) : "", e.account === "CAISSE" ? "530 Caisse" : "512 Banque", e.method ?? "", e.reconciled ? "oui" : ""])].map((r) => r.map(esc).join(";")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="journal-${season?.label ?? yy}.csv"` } });
}
