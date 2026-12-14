import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import { db } from "./db";
import { getAsso, getLogo, currentSeason } from "./association";
import { buildPdf, clean, eurPdf, type Block } from "./pdf";
import { baseUrl } from "./urls";
import { WEEKDAYS, longDate, time } from "./format";

/** Forum des associations : documents à imprimer (flyer, affiche, bulletin papier, feuille de contacts). */
export const FORUM_NOTE = "Venu(e) par le forum des associations";
export const FORUM_DOCS = {
  flyer: "Flyers à distribuer (2 par page A4, à couper)",
  affiche: "Affiche du stand (A4, à agrandir en A3)",
  bulletin: "Bulletin d'adhésion papier",
  contacts: "Feuille « Restons en contact »",
} as const;
export type ForumDoc = keyof typeof FORUM_DOCS;

const hex = (h: string, d: RGB) => { const m = h.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : d; };
const wrap = (s: string, f: PDFFont, size: number, w: number) => { const out: string[] = []; let line = ""; for (const word of clean(s).split(/\s+/).filter(Boolean)) { const t = line ? `${line} ${word}` : word; if (f.widthOfTextAtSize(t, size) > w && line) { out.push(line); line = word; } else line = t; } if (line) out.push(line); return out; };

async function data(eventId: string) {
  const e = await db.event.findUnique({ where: { id: eventId } });
  if (!e) return null;
  const season = await db.season.findFirst({ where: { OR: [{ openOnline: true }, { preOpen: true }], end: { gte: new Date() } }, orderBy: { start: "desc" } }) ?? (await currentSeason());
  const [a, logo, groups, formulas] = await Promise.all([
    getAsso(), getLogo(),
    season ? db.group.findMany({ where: { seasonId: season.id, active: true, publicVisible: true, apa: false }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], include: { facility: { select: { name: true } } } }) : [],
    season ? db.formula.findMany({ where: { seasonId: season.id, active: true, publicVisible: true }, orderBy: { position: "asc" } }) : [],
  ]);
  const url = `${baseUrl()}/adhesion?origine=forum`;
  return { e, a, logo, season, groups, formulas, url, short: `${baseUrl().replace(/^https?:\/\//, "")}/adhesion` };
}
type D = NonNullable<Awaited<ReturnType<typeof data>>>;

async function embedLogo(doc: PDFDocument, logo: string | null) {
  if (!logo) return null;
  try { const b = Buffer.from(logo.split(",")[1], "base64"); return logo.startsWith("data:image/png") ? await doc.embedPng(b) : await doc.embedJpg(b); } catch { return null; }
}
const contact = (d: D) => clean([d.a.phone, d.a.email, d.a.website].filter(Boolean).join("  -  "));
const groupLine = (g: D["groups"][number]) => clean(`${WEEKDAYS[g.weekday]} ${g.startTime}  ${g.name}${g.facility ? `, ${g.facility.name}` : ""}`);

/** Un flyer A5 paysage dessiné dans le cadre (x, y) d'une page. */
async function drawFlyer(page: PDFPage, doc: PDFDocument, d: D, oy: number, f: { font: PDFFont; bold: PDFFont; qr: Awaited<ReturnType<PDFDocument["embedPng"]>>; logo: Awaited<ReturnType<typeof embedLogo>> }) {
  const brand = hex(d.a.siteColor, rgb(0.25, 0.43, 0.37)), accent = hex(d.a.siteAccent, rgb(0.91, 0.72, 0.43)), ink = rgb(0.11, 0.16, 0.14), muted = rgb(0.38, 0.42, 0.4), white = rgb(1, 1, 1);
  const H = 421;
  page.drawRectangle({ x: 0, y: oy, width: 215, height: H, color: brand });
  let y = oy + H - 40;
  if (f.logo) { const h = 40, w = Math.min(150, (f.logo.width / f.logo.height) * h); page.drawRectangle({ x: 24, y: y - h + 6, width: w + 8, height: h + 8, color: white }); page.drawImage(f.logo, { x: 28, y: y - h + 10, width: w, height: h }); y -= h + 16; }
  for (const l of wrap(d.a.name, f.bold, 15, 170)) { page.drawText(l, { x: 28, y, size: 15, font: f.bold, color: white }); y -= 19; }
  y -= 6;
  for (const l of wrap(d.a.heroTitle || d.a.tagline, f.font, 11, 170).slice(0, 3)) { page.drawText(l, { x: 28, y, size: 11, font: f.font, color: rgb(0.92, 0.95, 0.93) }); y -= 14; }
  page.drawRectangle({ x: 40, y: oy + 70, width: 136, height: 136, color: white });
  page.drawImage(f.qr, { x: 46, y: oy + 76, width: 124, height: 124 });
  page.drawText("Scannez pour adhérer", { x: 52, y: oy + 52, size: 10, font: f.bold, color: white });
  page.drawText(clean(d.short), { x: 28, y: oy + 30, size: 8, font: f.font, color: rgb(0.88, 0.92, 0.9) });

  const X = 240, W = 330;
  y = oy + H - 44;
  if (d.e.offer) {
    const lines = wrap(d.e.offer, f.bold, 12, W - 24);
    const h = lines.length * 15 + 16;
    page.drawRectangle({ x: X, y: y - h + 14, width: W, height: h, color: accent });
    lines.forEach((l, i) => page.drawText(l, { x: X + 12, y: y - i * 15, size: 12, font: f.bold, color: ink }));
    y -= h + 12;
  }
  page.drawText("Nos cours", { x: X, y, size: 13, font: f.bold, color: brand }); y -= 17;
  for (const g of d.groups.slice(0, 7)) { for (const l of wrap(groupLine(g), f.font, 9.5, W).slice(0, 2)) { page.drawText(l, { x: X, y, size: 9.5, font: f.font, color: ink }); y -= 12; } y -= 2; }
  if (!d.groups.length) { page.drawText("Planning à venir sur notre site.", { x: X, y, size: 9.5, font: f.font, color: muted }); y -= 14; }
  y -= 8;
  page.drawText("Tarifs", { x: X, y, size: 13, font: f.bold, color: brand }); y -= 17;
  for (const fm of d.formulas.slice(0, 5)) {
    const p = eurPdf(fm.price), pw = f.bold.widthOfTextAtSize(p, 9.5);
    const label = wrap(`${fm.label}${fm.kind === "CARTE" ? ` (${fm.sessions} séances)` : ""}`, f.font, 9.5, W - pw - 12)[0] ?? "";
    page.drawText(label, { x: X, y, size: 9.5, font: f.font, color: ink });
    page.drawText(p, { x: X + W - pw, y, size: 9.5, font: f.bold, color: ink }); y -= 13;
  }
  page.drawText(contact(d), { x: X, y: oy + 24, size: 8.5, font: f.font, color: muted });
}

async function flyer(d: D) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const qr = await doc.embedPng(await QRCode.toBuffer(d.url, { margin: 1, width: 360 }));
  const logo = await embedLogo(doc, d.logo);
  await drawFlyer(page, doc, d, 421, { font, bold, qr, logo });
  await drawFlyer(page, doc, d, 0, { font, bold, qr, logo });
  for (let x = 10; x < 595; x += 12) page.drawLine({ start: { x, y: 421 }, end: { x: x + 6, y: 421 }, thickness: 0.6, color: rgb(0.6, 0.6, 0.6) });
  return Buffer.from(await doc.save());
}

async function affiche(d: D) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const brand = hex(d.a.siteColor, rgb(0.25, 0.43, 0.37)), accent = hex(d.a.siteAccent, rgb(0.91, 0.72, 0.43)), ink = rgb(0.11, 0.16, 0.14), white = rgb(1, 1, 1);
  const logo = await embedLogo(doc, d.logo);
  page.drawRectangle({ x: 0, y: 600, width: 595, height: 242, color: brand });
  let y = 790;
  if (logo) { const h = 54, w = Math.min(200, (logo.width / logo.height) * h); page.drawRectangle({ x: 44, y: y - h + 2, width: w + 12, height: h + 12, color: white }); page.drawImage(logo, { x: 50, y: y - h + 8, width: w, height: h }); y -= h + 26; }
  for (const l of wrap(d.a.name, bold, 30, 500)) { page.drawText(l, { x: 50, y, size: 30, font: bold, color: white }); y -= 36; }
  for (const l of wrap(d.a.heroTitle || d.a.tagline, font, 17, 500).slice(0, 2)) { page.drawText(l, { x: 50, y, size: 17, font, color: rgb(0.92, 0.95, 0.93) }); y -= 22; }
  y = 570;
  if (d.e.offer) {
    const lines = wrap(d.e.offer, bold, 20, 470);
    const h = lines.length * 25 + 24;
    page.drawRectangle({ x: 50, y: y - h + 20, width: 495, height: h, color: accent });
    lines.forEach((l, i) => page.drawText(l, { x: 66, y: y - i * 25, size: 20, font: bold, color: ink }));
    y -= h + 24;
  }
  page.drawText(clean(`Nos cours ${d.season?.label ?? ""}`), { x: 50, y, size: 18, font: bold, color: brand }); y -= 26;
  for (const g of d.groups.slice(0, 8)) { page.drawText(groupLine(g), { x: 50, y, size: 13, font, color: ink }); y -= 19; }
  const qr = await doc.embedPng(await QRCode.toBuffer(d.url, { margin: 1, width: 500 }));
  page.drawImage(qr, { x: 50, y: 80, width: 170, height: 170 });
  page.drawText("Adhérez en ligne", { x: 245, y: 210, size: 22, font: bold, color: brand });
  page.drawText("ou réservez un cours d'essai :", { x: 245, y: 186, size: 14, font, color: ink });
  page.drawText("scannez avec votre téléphone", { x: 245, y: 166, size: 14, font, color: ink });
  page.drawText(clean(d.short), { x: 245, y: 130, size: 12, font: bold, color: ink });
  page.drawText(contact(d), { x: 245, y: 108, size: 10, font, color: rgb(0.38, 0.42, 0.4) });
  if (d.e.stand) page.drawText(clean(d.e.stand), { x: 50, y: 40, size: 11, font: bold, color: brand });
  return Buffer.from(await doc.save());
}

async function bulletin(d: D) {
  const dots = "..............................................................";
  const blocks: Block[] = [
    { t: "title", text: `Bulletin d'adhésion ${d.season?.label ?? ""}` },
    { t: "p", text: `À remplir sur le stand ou à rapporter au premier cours. Plus rapide : ${d.short}`, size: 9 },
    { t: "space", h: 8 },
    { t: "kv", rows: [["Nom, prénom", dots], ["Date de naissance", dots], ["Adresse", dots], ["Code postal, ville", dots], ["E-mail", dots], ["Téléphone", dots], ["Personne à prévenir", dots]] },
    { t: "space", h: 6 },
    { t: "table", head: ["", "Formule", "Prix"], widths: [30, 395, 70], right: [2], rows: d.formulas.map((f) => ["[  ]", `${f.label}${f.kind === "CARTE" ? ` (${f.sessions} séances)` : ""}${f.reduced ? " (sur justificatif)" : ""}`, eurPdf(f.price)]) },
    { t: "table", head: ["", "Cours souhaité(s)", "Lieu"], widths: [30, 300, 165], rows: d.groups.map((g) => ["[  ]", `${WEEKDAYS[g.weekday]} ${g.startTime}-${g.endTime}  ${g.name}`, g.facility?.name ?? ""]) },
    { t: "p", text: d.a.healthRule === "CERTIFICAT" ? "[  ] Je fournirai un certificat médical de non contre-indication à la pratique du yoga." : "[  ] J'atteste avoir répondu NON à toutes les questions du questionnaire de santé (QS-SPORT). Sinon, je fournirai un certificat médical.", size: 9.5 },
    { t: "p", text: "[  ] J'autorise l'association à utiliser des photos où j'apparais.     [  ] J'ai pris connaissance du règlement intérieur.", size: 9.5 },
    { t: "p", text: "Règlement :  [  ] chèque   [  ] 3 chèques   [  ] espèces   [  ] chèques-vacances   [  ] Pass'Sport   [  ] en ligne", size: 9.5 },
    { t: "space", h: 6 },
    { t: "p", text: `Vos données servent uniquement à la gestion de votre adhésion par ${d.a.name}. Vous pouvez y accéder ou les faire supprimer en écrivant à ${d.a.email || "l'association"}.`, size: 8 },
    { t: "sign", label: "Date et signature :" },
  ];
  return buildPdf(blocks);
}

async function contacts(d: D) {
  const blocks: Block[] = [
    { t: "title", text: "Restons en contact" },
    { t: "p", text: `${clean(d.e.title)}${d.e.stand ? `, ${d.e.stand}` : ""}. Laissez-nous vos coordonnées : nous vous enverrons le planning et une invitation à un cours d'essai. Rien d'autre, et vous pourrez vous désinscrire à tout moment.`, size: 9.5 },
    { t: "space", h: 6 },
    { t: "table", head: ["Nom, prénom", "E-mail", "Téléphone", "Cours qui vous intéresse", "Essai ?"], widths: [115, 140, 80, 120, 40], rows: Array.from({ length: 24 }, () => ["", "", "", "", ""]) },
  ];
  return buildPdf(blocks, { footer: `${d.a.name} : données utilisées uniquement pour vous recontacter au sujet des cours, supprimées au bout d'un an sans adhésion.` });
}

export async function forumPdf(eventId: string, kind: ForumDoc) {
  const d = await data(eventId);
  if (!d) return null;
  const bytes = kind === "flyer" ? await flyer(d) : kind === "affiche" ? await affiche(d) : kind === "bulletin" ? await bulletin(d) : await contacts(d);
  return { bytes, name: `${FORUM_DOCS[kind].split(" (")[0].replace(/[«»]/g, "").trim()} - ${d.e.title}.pdf` };
}

/** Texte prêt à envoyer aux contacts pris au stand. */
export async function forumMail(eventId: string) {
  const d = await data(eventId);
  if (!d) return "";
  return `Bonjour,\n\nMerci d'être passé(e) nous voir au ${d.e.title} (${longDate(d.e.start)}, ${time(d.e.start)}).\n\nNos cours :\n${d.groups.map((g) => `- ${WEEKDAYS[g.weekday]} ${g.startTime} : ${g.name}${g.facility ? `, ${g.facility.name}` : ""}`).join("\n")}\n\n${d.e.offer ? `${d.e.offer}\n\n` : ""}Adhésion en ligne : ${d.url}\n\nÀ bientôt sur le tapis,\n${d.a.name}`;
}
