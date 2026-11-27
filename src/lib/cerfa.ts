import { db } from "./db";
import { getAsso } from "./association";
import { date } from "./format";
import { buildPdf, eurPdf, inWords } from "./pdf";

const METHOD: Record<string, string> = { ESPECES: "Remise d'espèces", CHEQUE: "Chèque", VIREMENT: "Virement, prélèvement, carte bancaire", CB: "Virement, prélèvement, carte bancaire" };
const NATURE: Record<string, string> = { NUMERAIRE: "Numéraire", NATURE: "Don en nature", ABANDON_FRAIS: "Abandon de frais (bénévole)" };

/** Reçu au titre des dons à certains organismes d'intérêt général (modèle Cerfa n° 11580*05, art. 200, 238 bis et 978 du CGI). */
export async function receiptPdf(id: string) {
  const r = await db.donationReceipt.findUniqueOrThrow({ where: { id } });
  const a = await getAsso();
  return buildPdf([
    { t: "title", text: "Reçu au titre des dons à certains organismes d'intérêt général" },
    { t: "p", text: `Articles 200, 238 bis et 978 du code général des impôts - modèle Cerfa n° 11580*05 - Reçu n° ${r.number}`, size: 9, color: [0.4, 0.4, 0.45] },
    { t: "p", text: "Bénéficiaire des versements", bold: true },
    { t: "kv", rows: [["Nom", a.name], ["Adresse", [a.address, a.postalCode, a.city].filter(Boolean).join(" ")], ["N° RNA / SIREN", [a.rna, a.siren].filter(Boolean).join(" / ") || "—"], ["Objet", a.objet || "Pratique et promotion du yoga"], ["Qualité", "Association loi 1901 d'intérêt général, ayant un caractère sportif / culturel / éducatif"]] },
    { t: "p", text: "Donateur", bold: true },
    { t: "kv", rows: [["Nom, prénom ou dénomination", r.donorName], ["Adresse", r.donorAddress || "—"]] },
    { t: "p", text: `Le bénéficiaire reconnaît avoir reçu au titre des dons et versements ouvrant droit à réduction d'impôt la somme de : ${eurPdf(r.amount)}`, bold: true },
    { t: "kv", rows: [["Somme en toutes lettres", inWords(r.amount)], ["Date du versement ou du don", date(r.date)], ["Forme du don", "Déclaration de don manuel ou acte sous seing privé"], ["Nature du don", NATURE[r.nature] ?? r.nature], ["Mode de versement", r.nature === "ABANDON_FRAIS" ? "Renonciation au remboursement des frais engagés" : METHOD[r.method] ?? r.method]] },
    { t: "p", text: "Le bénéficiaire certifie sur l'honneur que les dons et versements qu'il reçoit ouvrent droit à la réduction d'impôt prévue à l'article 200 du CGI (particuliers : 66 % du montant dans la limite de 20 % du revenu imposable) et, le cas échéant, à l'article 238 bis du CGI (entreprises).", size: 9 },
    { t: "space", h: 10 },
    { t: "sign", label: `Le ${date(r.createdAt)}, ${a.treasurer || a.president || ""} - signature` },
  ], { footer: `${a.name} - reçu fiscal ${r.number} - à conserver par le donateur (justificatif fiscal)` });
}
