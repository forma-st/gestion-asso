import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { getAsso, getLogo } from "@/lib/association";
import { clean } from "@/lib/pdf";
import { baseUrl } from "@/lib/urls";
import { date } from "@/lib/format";

const hex = (h: string) => { const m = h.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(0.11, 0.37, 0.84); };

/** Carte cadeau à imprimer (A5 paysage) : titre, bénéficiaire, mot, code et QR code vers la réservation. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const g = await db.giftCard.findUnique({ where: { token }, include: { template: true } });
  if (!g || g.status === "ANNULE") return new Response("Introuvable", { status: 404 });
  const [a, logo] = await Promise.all([getAsso(), getLogo()]);
  const c = { name: a.name, phone: a.phone, email: a.email };
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 420]);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), it = await doc.embedFont(StandardFonts.HelveticaOblique);
  const col = hex(g.template?.color ?? a.siteColor), navy = rgb(0.07, 0.13, 0.11), white = rgb(1, 1, 1);
  page.drawRectangle({ x: 0, y: 0, width: 595, height: 420, color: navy });
  page.drawRectangle({ x: 0, y: 0, width: 230, height: 420, color: col });
  if (logo) { try { const b = Buffer.from(logo.split(",")[1], "base64"); const img = logo.startsWith("data:image/png") ? await doc.embedPng(b) : await doc.embedJpg(b); const h = 44, w = Math.min(170, (img.width / img.height) * h); page.drawRectangle({ x: 26, y: 340, width: w + 16, height: h + 12, color: white }); page.drawImage(img, { x: 34, y: 346, width: w, height: h }); } catch {} }
  else page.drawText(clean(c.name), { x: 30, y: 360, size: 16, font: bold, color: white });
  page.drawText("BON CADEAU", { x: 30, y: 290, size: 26, font: bold, color: white });
  const qr = await QRCode.toBuffer(`${baseUrl()}/bon/${g.token}`, { margin: 1, width: 300 });
  const q = await doc.embedPng(qr);
  page.drawRectangle({ x: 40, y: 92, width: 150, height: 150, color: white });
  page.drawImage(q, { x: 48, y: 100, width: 134, height: 134 });
  page.drawText("Scannez pour réserver", { x: 50, y: 74, size: 10, font, color: white });
  page.drawText(clean(`${baseUrl().replace(/^https?:\/\//, "")}/bon`), { x: 30, y: 40, size: 9, font, color: rgb(0.92, 0.95, 1) });
  // texte à droite, avec retour à la ligne
  const wrap = (s: string, f: typeof font, size: number, w: number) => { const out: string[] = []; let line = ""; for (const word of clean(s).split(/\s+/)) { const t = line ? `${line} ${word}` : word; if (f.widthOfTextAtSize(t, size) > w && line) { out.push(line); line = word; } else line = t; } if (line) out.push(line); return out; };
  let y = 360;
  for (const l of wrap(g.title, bold, 22, 320)) { page.drawText(l, { x: 252, y, size: 22, font: bold, color: white }); y -= 27; }
  y -= 8;
  page.drawText(clean(`Pour ${g.recipientName}`), { x: 252, y, size: 14, font: bold, color: rgb(0.85, 0.9, 1) }); y -= 18;
  page.drawText(clean(`de la part de ${g.buyerName}`), { x: 252, y, size: 11, font, color: rgb(0.75, 0.8, 0.9) }); y -= 26;
  if (g.message) for (const l of wrap(`« ${g.message} »`, it, 11, 320).slice(0, 5)) { page.drawText(l, { x: 252, y, size: 11, font: it, color: white }); y -= 15; }
  page.drawText("CODE", { x: 252, y: 112, size: 9, font: bold, color: rgb(0.7, 0.76, 0.88) });
  page.drawText(g.code, { x: 252, y: 88, size: 22, font: bold, color: white });
  page.drawText(clean(`${g.sessions > 1 ? `${g.sessions} séances - ` : ""}Valable jusqu'au ${date(g.expiresAt)}`), { x: 252, y: 62, size: 10, font, color: rgb(0.8, 0.85, 0.95) });
  page.drawText(clean([c.name, c.phone, c.email].filter(Boolean).join("  -  ")), { x: 252, y: 40, size: 8.5, font, color: rgb(0.65, 0.7, 0.82) });
  return new Response(new Uint8Array(await doc.save()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="bon-cadeau-${g.code}.pdf"`, "Cache-Control": "private, no-store" } });
}
