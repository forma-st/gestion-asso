import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { fromParis } from "@/lib/format";
import { categoryLabel } from "@/lib/ledger";

/**
 * Fichier des écritures comptables (FEC, art. A47 A-1 du LPF) : 18 colonnes séparées par des tabulations.
 * Chaque recette / dépense de trésorerie donne deux lignes équilibrées : compte de trésorerie (512 / 530) et compte de charge ou de produit.
 */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const p = new URL(req.url).searchParams.get("p") ?? "";
  const season = p.startsWith("Y") ? null : await db.season.findUnique({ where: { id: p } });
  const yy = p.startsWith("Y") ? p.slice(1) : String(new Date().getFullYear());
  const from = season?.start ?? fromParis(`${yy}-01-01`), to = season?.end ?? fromParis(`${yy}-12-31`, "23:59");
  const [rows, a] = await Promise.all([db.entry.findMany({ where: { date: { gte: from, lte: to }, amount: { not: 0 } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }), getAsso()]);
  const d8 = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d).replace(/-/g, "");
  const n = (x: number) => x.toFixed(2).replace(".", ",");
  const acc = (c: string) => c.padEnd(6, "0");
  const txt = (v: string) => v.replace(/[\t\r\n|]/g, " ").trim();
  const head = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"];
  const out = [head.join("\t")];
  rows.forEach((e, i) => {
    const [jc, jl, tr, trl] = e.account === "CAISSE" ? ["CA", "Caisse", "530000", "Caisse"] : ["BQ", "Banque", "512000", "Banque"];
    const num = `${jc}${String(i + 1).padStart(6, "0")}`, day = d8(e.date), lib = txt(e.label).slice(0, 100), ref = txt(e.reference && !e.reference.startsWith("BANK:") && !e.reference.startsWith("QONTO:") ? e.reference : num).slice(0, 40);
    const amt = Math.abs(e.amount), recette = e.amount > 0;
    const base = [jc, jl, num, day];
    const tail = [ref, day, lib];
    out.push([...base, tr, trl, "", "", ...tail, recette ? n(amt) : "0,00", recette ? "0,00" : n(amt), "", "", day, "", ""].join("\t"));
    out.push([...base, acc(e.category), txt(categoryLabel(e.category)).slice(0, 60), "", "", ...tail, recette ? "0,00" : n(amt), recette ? n(amt) : "0,00", "", "", day, "", ""].join("\t"));
  });
  const siren = (a.siren || a.siret).replace(/\D/g, "").slice(0, 9) || "000000000";
  return new Response(out.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${siren}FEC${d8(to)}.txt"` } });
}
