import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getAsso, getLogo } from "./association";

/** Les polices standard PDF ne connaissent que le WinAnsi : on remplace les caractères hors jeu. */
export const clean = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[–—]/g, "-").replace(/ | /g, " ").replace(/[^\x00-\xff€]/g, "");
export const eurPdf = (n: number) => clean(new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n));

export type Block =
  | { t: "title"; text: string }
  | { t: "p"; text: string; size?: number; bold?: boolean; color?: [number, number, number] }
  | { t: "kv"; rows: [string, string][] }
  | { t: "table"; head: string[]; rows: string[][]; widths: number[]; right?: number[] }
  | { t: "space"; h: number }
  | { t: "sign"; label: string }
  | { t: "page" };

/** Document A4 à l'en-tête de l'association (attestations, factures, reçus). */
export async function buildPdf(blocks: Block[], opts: { footer?: string } = {}) {
  const a = await getAsso();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  const M = 50, W = 595 - 2 * M;
  let y = 792;
  const hex = a.siteColor.replace("#", "");
  const brand = rgb(parseInt(hex.slice(0, 2), 16) / 255 || 0.25, parseInt(hex.slice(2, 4), 16) / 255 || 0.43, parseInt(hex.slice(4, 6), 16) / 255 || 0.37);
  const logo = await getLogo();
  let x0 = M;
  if (logo) {
    try {
      const bytes = Buffer.from(logo.split(",")[1], "base64");
      const img = logo.startsWith("data:image/png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const h = 46, w = (img.width / img.height) * h;
      page.drawImage(img, { x: M, y: y - h + 10, width: w, height: h });
      x0 = M + w + 12;
    } catch { /* logo illisible : ignoré */ }
  }
  page.drawText(clean(a.name), { x: x0, y, size: 15, font: bold, color: brand });
  const sub = [[a.address, [a.postalCode, a.city].filter(Boolean).join(" ")].filter(Boolean).join(", "), [a.email, a.phone].filter(Boolean).join(" · "), [a.rna && `RNA ${a.rna}`, a.siret && `SIRET ${a.siret}`].filter(Boolean).join(" · ")].filter(Boolean);
  sub.forEach((l, i) => page.drawText(clean(l), { x: x0, y: y - 15 - i * 11, size: 8.5, font, color: rgb(0.35, 0.38, 0.42) }));
  y -= 70;
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1.2, color: brand });
  y -= 28;

  const wrap = (text: string, f: PDFFont, size: number, width: number) => {
    const out: string[] = [];
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const w of para.split(" ")) {
        const t = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  };
  const need = (h: number) => { if (y - h < 70) { page = doc.addPage([595, 842]); y = 790; } };
  const footer = (p: PDFPage) => {
    const f = opts.footer ?? `${a.name} - association loi 1901${a.rna ? ` - ${a.rna}` : ""}`;
    wrap(f, font, 7.5, W).forEach((l, i) => p.drawText(l, { x: M, y: 40 - i * 9, size: 7.5, font, color: rgb(0.5, 0.5, 0.55) }));
  };

  for (const b of blocks) {
    if (b.t === "title") { need(30); page.drawText(clean(b.text), { x: M, y, size: 17, font: bold, color: rgb(0.1, 0.12, 0.15) }); y -= 28; }
    else if (b.t === "p") { const size = b.size ?? 10; for (const l of wrap(b.text, b.bold ? bold : font, size, W)) { need(size + 4); page.drawText(l, { x: M, y, size, font: b.bold ? bold : font, color: b.color ? rgb(...b.color) : rgb(0.15, 0.17, 0.2) }); y -= size + 4; } y -= 4; }
    else if (b.t === "space") y -= b.h;
    else if (b.t === "kv") { for (const [k, v] of b.rows) { const lines = wrap(v, font, 10, W - 170); need(lines.length * 14); page.drawText(clean(k), { x: M, y, size: 9.5, font: bold, color: rgb(0.35, 0.38, 0.42) }); lines.forEach((l, i) => page.drawText(l, { x: M + 170, y: y - i * 13, size: 10, font })); y -= lines.length * 13 + 5; } y -= 6; }
    else if (b.t === "table") {
      const xs = b.widths.reduce<number[]>((acc, w, i) => [...acc, (acc[i] ?? M) + w], [M]);
      const row = (cells: string[], f: PDFFont, bg?: boolean) => {
        need(20);
        if (bg) page.drawRectangle({ x: M, y: y - 5, width: W, height: 18, color: rgb(0.95, 0.96, 0.97) });
        cells.forEach((c, i) => { const txt = clean(c); const right = b.right?.includes(i); const w = f.widthOfTextAtSize(txt, 9.5); page.drawText(txt, { x: right ? xs[i + 1] - w - 4 : xs[i] + 4, y, size: 9.5, font: f }); });
        y -= 18;
      };
      row(b.head, bold, true);
      b.rows.forEach((r) => row(r, r[0]?.startsWith("Total") ? bold : font));
      y -= 8;
    } else if (b.t === "page") { page = doc.addPage([595, 842]); y = 790; }
    else if (b.t === "sign") { need(70); page.drawText(clean(b.label), { x: M + W - 220, y, size: 10, font }); y -= 60; }
  }
  doc.getPages().forEach(footer);
  return Buffer.from(await doc.save());
}

/** Nom de fichier : version ASCII de secours + nom accentué (RFC 5987), pour éviter « Ã » dans les navigateurs. */
export const pdfResponse = (bytes: Buffer, name: string) => {
  const ascii = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}` } });
};

/** Montant en toutes lettres (reçus fiscaux). */
export function inWords(n: number) {
  const u = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
  const t = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];
  const lt100 = (x: number): string => {
    if (x < 20) return u[x];
    const d = Math.floor(x / 10), r = x % 10;
    if (d === 7 || d === 9) return `${t[d]}-${r === 1 && d === 7 ? "et-" : ""}${u[10 + r]}`;
    if (r === 0) return d === 8 ? "quatre-vingts" : t[d];
    return `${t[d]}-${r === 1 && d !== 8 ? "et-" : ""}${u[r]}`;
  };
  const lt1000 = (x: number): string => { const c = Math.floor(x / 100), r = x % 100; const cs = c === 0 ? "" : c === 1 ? "cent" : `${u[c]} cent${r === 0 ? "s" : ""}`; return [cs, r ? lt100(r) : ""].filter(Boolean).join(" "); };
  const words = (x: number): string => { if (x === 0) return "zéro"; const k = Math.floor(x / 1000), r = x % 1000; return [k === 0 ? "" : k === 1 ? "mille" : `${lt1000(k)} mille`, r ? lt1000(r) : ""].filter(Boolean).join(" "); };
  const e = Math.floor(n), c = Math.round((n - e) * 100);
  return `${words(e)} euro${e > 1 ? "s" : ""}${c ? ` et ${words(c)} centime${c > 1 ? "s" : ""}` : ""}`;
}
