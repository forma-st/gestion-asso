import type { Invoice } from "@prisma/client";
import { db } from "./db";
import { getAsso } from "./association";
import { date, eur } from "./format";
import { buildPdf, eurPdf } from "./pdf";
import { buildCii, embedFacturX, type InvLine } from "./facturx";
import { accountOf } from "./ledger";
import { sendMail } from "./mail";

const PREFIX: Record<string, string> = { DEVIS: "DEV", FACTURE: "FAC", AVOIR: "AV" };
const KIND: Record<string, string> = { DEVIS: "Devis", FACTURE: "Facture", AVOIR: "Avoir" };
export const NATURES: Record<string, string> = { SERVICES: "Prestation de services", BIENS: "Livraison de biens", MIXTE: "Biens et services" };
export const CLIENT_KINDS: Record<string, string> = { PUBLIC: "Collectivité / organisme public (Chorus Pro)", ENTREPRISE: "Entreprise", ASSOCIATION: "Association", PARTICULIER: "Particulier" };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Numérotation chronologique continue, sans trou, par type et par année (obligation légale pour les factures). */
export async function nextNumber(kind: string) {
  const prefix = `${PREFIX[kind]}-${new Date().getFullYear()}-`;
  const last = await db.invoice.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" }, select: { number: true } });
  return `${prefix}${String((last?.number ? Number(last.number.slice(prefix.length)) || 0 : 0) + 1).padStart(4, "0")}`;
}

/** Copie figée des données du client sur la facture (elles ne doivent plus changer une fois émise). */
export async function clientSnapshot(clientId: string) {
  const c = await db.client.findUnique({ where: { id: clientId } });
  if (!c) return null;
  return {
    clientId: c.id, clientName: c.name, clientKind: c.kind, clientEmail: c.email, clientSiren: c.siren, clientSiret: c.siret,
    clientAddress: [c.address].filter(Boolean).join("\n") || null, clientPostalCode: c.postalCode, clientCity: c.city,
    serviceCode: c.serviceCode, engagementNumber: c.engagementNumber,
  };
}

/** Émission : numéro définitif, échéance, et pour un prélèvement l'échéance à prélever. */
export async function issueInvoiceCore(id: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, include: { contract: true } });
  if (inv.status !== "BROUILLON") return inv;
  const terms = inv.contract?.paymentTermsDays ?? 30;
  const issued = await db.invoice.update({ where: { id }, data: { status: "EMISE", number: await nextNumber(inv.kind), issueDate: new Date(), dueDate: inv.dueDate ?? new Date(Date.now() + terms * 864e5) } });
  if (issued.kind === "FACTURE" && issued.paymentMethod === "PRELEVEMENT") await queueDirectDebit(issued);
  return issued;
}

/** Facture payable par prélèvement : une échéance « à prélever » est ajoutée à la prochaine remise SEPA. */
async function queueDirectDebit(inv: Invoice) {
  if (await db.payment.findFirst({ where: { invoiceId: inv.id } })) return;
  const mandate = await db.sepaMandate.findFirst({ where: { status: "ACTIF", OR: [...(inv.memberId ? [{ memberId: inv.memberId }] : []), ...(inv.clientId ? [{ clientId: inv.clientId }] : [])] }, orderBy: { signedAt: "desc" } });
  await db.payment.create({ data: { invoiceId: inv.id, memberId: inv.memberId, label: `Facture ${inv.number}`, amount: inv.total, method: "PRELEVEMENT", dueDate: inv.dueDate, mandateId: mandate?.id ?? null } });
}

/** Règlement complet d'une facture (virement, chèque…) : statut payé et recette en comptabilité. */
export async function markInvoicePaidCore(id: string, method: string, paidAt: Date, category?: string, extra: { reconciled?: boolean; reference?: string; bankRef?: string } = {}) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, include: { contract: true } });
  if (inv.status === "PAYEE") return inv;
  await db.invoice.update({ where: { id }, data: { status: "PAYEE", paidAt } });
  await db.entry.create({ data: { date: paidAt, label: `Facture ${inv.number} — ${inv.clientName}`.slice(0, 200), amount: inv.total, category: category ?? inv.contract?.category ?? "706", account: accountOf(method), method, reference: extra.reference ?? inv.number, invoiceId: inv.id, bankRef: extra.bankRef, reconciled: extra.reconciled ?? false } });
  // une échéance de prélèvement encore en attente n'a plus lieu d'être
  await db.payment.deleteMany({ where: { invoiceId: id, paidAt: null, batchId: null } });
  return inv;
}

/** Après un paiement lié (prélèvement exécuté) : la facture passe « payée » quand le total est couvert. */
export async function refreshInvoice(id: string) {
  const inv = await db.invoice.findUnique({ where: { id } });
  if (!inv || inv.status !== "EMISE") return;
  const paid = await db.payment.aggregate({ where: { invoiceId: id, paidAt: { not: null } }, _sum: { amount: true } });
  if ((paid._sum.amount ?? 0) >= inv.total - 0.01) await db.invoice.update({ where: { id }, data: { status: "PAYEE", paidAt: new Date() } });
}

/** PDF du devis / de la facture / de l'avoir, avec les mentions obligatoires et, une fois émis, le XML Factur-X intégré. */
export async function invoicePdf(id: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, include: { payments: { include: { mandate: true } } } });
  const a = await getAsso();
  const lines = JSON.parse(inv.lines) as InvLine[];
  const mandate = inv.payments.find((p) => p.mandate)?.mandate;
  const pro = inv.clientKind && inv.clientKind !== "PARTICULIER";
  const client = [inv.clientName, inv.clientAddress, [inv.clientPostalCode, inv.clientCity].filter(Boolean).join(" "), inv.clientSiren ? `SIREN ${inv.clientSiren}` : inv.clientSiret ? `SIRET ${inv.clientSiret}` : ""].filter(Boolean).join("\n");
  const kv: [string, string][] = [["Date", date(inv.issueDate ?? inv.createdAt)], [inv.kind === "DEVIS" ? "Valable jusqu'au" : "Échéance", inv.dueDate ? date(inv.dueDate) : "à réception"], ["Client", client], ["Objet", inv.label], ["Nature de l'opération", NATURES[inv.operationNature] ?? NATURES.SERVICES]];
  if (inv.period) { const [y, m] = inv.period.split("-").map(Number); kv.push(["Période", new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)))]); }
  if (inv.deliveryAddress) kv.push(["Lieu de la prestation", inv.deliveryAddress]);
  if (inv.engagementNumber) kv.push(["N° d'engagement / commande", inv.engagementNumber]);
  if (inv.serviceCode) kv.push(["Code service", inv.serviceCode]);
  const payText = inv.paymentMethod === "PRELEVEMENT"
    ? `Règlement par prélèvement SEPA${inv.dueDate ? ` le ${date(inv.dueDate)} ou dans les jours suivants` : ""}${mandate ? ` - mandat ${mandate.rum}` : ""}${a.sepaIcs ? ` - ICS ${a.sepaIcs}` : ""}.`
    : `Règlement par virement${a.iban ? ` - IBAN ${a.iban}${a.bic ? ` - BIC ${a.bic}` : ""}` : ""} en rappelant le n° ${inv.number ?? "de facture"}, ou par chèque à l'ordre de ${a.name}.`;
  const pdf = await buildPdf([
    { t: "title", text: `${KIND[inv.kind]} ${inv.number ?? "- BROUILLON"}` },
    { t: "kv", rows: kv },
    { t: "table", head: ["Désignation", "Qté", "P.U.", "Total"], widths: [285, 50, 80, 80], right: [1, 2, 3], rows: [...lines.map((l) => [l.label, String(l.quantity).replace(".", ","), eurPdf(l.unitPrice), eurPdf(l.quantity * l.unitPrice)]), ["Total net à payer", "", "", eurPdf(inv.total)]] },
    { t: "p", text: a.vatMention || "TVA non applicable, article 261-7-1° b du CGI", bold: true, size: 9 },
    ...(inv.notes ? [{ t: "p" as const, text: inv.notes, size: 9 }] : []),
    ...(inv.kind === "FACTURE" ? [{ t: "p" as const, text: `${payText} Pas d'escompte pour paiement anticipé.${pro ? " En cas de retard : pénalités au taux de 3 fois le taux d'intérêt légal et indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 du code de commerce)." : ""}`, size: 8, color: [0.4, 0.4, 0.45] as [number, number, number] }] : []),
    ...(inv.kind === "DEVIS" ? [{ t: "p" as const, text: "Bon pour accord - date et signature du client :", size: 9 }, { t: "space" as const, h: 50 }] : []),
  ], { footer: `${a.name} - association loi 1901${a.rna ? ` - RNA ${a.rna}` : ""}${a.siret ? ` - SIRET ${a.siret}` : a.siren ? ` - SIREN ${a.siren}` : ""}${a.vatNumber ? ` - TVA ${a.vatNumber}` : ""} - ${[a.address, a.postalCode, a.city].filter(Boolean).join(" ")}` });
  if (inv.kind === "DEVIS" || !inv.number) return { pdf, inv };
  const xml = buildCii(inv, a, { ics: a.sepaIcs, mandateRum: mandate?.rum, debtorIban: mandate?.iban });
  return { pdf: await embedFacturX(pdf, xml, `${KIND[inv.kind]} ${inv.number}`), inv, xml };
}

/** XML seul (dépôt sur une plateforme agréée ou sur Chorus Pro). */
export async function invoiceXml(id: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, include: { payments: { include: { mandate: true } } } });
  const a = await getAsso();
  const mandate = inv.payments.find((p) => p.mandate)?.mandate;
  return { inv, xml: buildCii(inv, a, { ics: a.sepaIcs, mandateRum: mandate?.rum, debtorIban: mandate?.iban }) };
}

/** Envoi par e-mail (PDF avec le XML intégré + XML séparé). */
export async function sendInvoiceMail(id: string, reminder = false) {
  const { pdf, inv, xml } = await invoicePdf(id);
  const a = await getAsso();
  if (!inv.clientEmail) return { status: "ERREUR", error: "Pas d'adresse e-mail pour ce client." };
  const kind = KIND[inv.kind].toLowerCase();
  const text = reminder
    ? `Bonjour,\n\nSauf erreur de notre part, la facture ${inv.number} du ${date(inv.issueDate)} (${eur(inv.total)}), arrivée à échéance le ${date(inv.dueDate)}, n'a pas encore été réglée.\n\nVous la trouverez de nouveau en pièce jointe. Si le règlement est déjà parti, merci de ne pas tenir compte de ce message.\n\nBien cordialement,\n${a.treasurer || a.name}`
    : `Bonjour,\n\nVeuillez trouver ci-joint notre ${kind} ${inv.number} : ${inv.label} (${eur(inv.total)}${inv.dueDate && inv.kind === "FACTURE" ? `, échéance le ${date(inv.dueDate)}` : ""}).\n\nLe fichier PDF contient la facture électronique au format Factur-X (fichier XML joint également).\n\nBien cordialement,\n${a.treasurer || a.name}`;
  const r = await sendMail({ to: inv.clientEmail, subject: `${a.name} : ${reminder ? "rappel - " : ""}${kind} ${inv.number}`, text, attachments: [{ filename: `${inv.number}.pdf`, content: pdf }, ...(xml ? [{ filename: `${inv.number}.xml`, content: Buffer.from(xml) }] : [])] });
  if (r.status !== "ERREUR") await db.invoice.update({ where: { id }, data: reminder ? { remindedAt: new Date() } : { transmission: inv.transmission === "AUCUNE" ? "EMAIL" : inv.transmission, transmittedAt: inv.transmittedAt ?? new Date() } });
  return r;
}

/** Recettes « lucratives » de l'année civile (suivi du seuil de franchise des impôts commerciaux). */
export async function lucrativeRevenue(year = new Date().getFullYear()) {
  const a = await getAsso();
  const cats = a.lucrativeCategories.split(/[,;\s]+/).filter(Boolean);
  const from = new Date(Date.UTC(year, 0, 1)), to = new Date(Date.UTC(year + 1, 0, 1));
  const s = await db.entry.aggregate({ where: { category: { in: cats }, date: { gte: from, lt: to }, amount: { gt: 0 } }, _sum: { amount: true } });
  const threshold = Number(a.lucrativeThreshold) || 0;
  const amount = r2(s._sum.amount ?? 0);
  return { amount, threshold, ratio: threshold ? amount / threshold : 0, categories: cats };
}
