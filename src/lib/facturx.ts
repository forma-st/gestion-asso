import type { Invoice } from "@prisma/client";
import { AFRelationship, PDFDocument, PDFName } from "pdf-lib";
import type { Asso } from "./association";

/**
 * Facture électronique structurée (réforme 2026-2027) :
 * XML UN/CEFACT CII au profil EN 16931 (= Factur-X « EN 16931 »), accepté seul par les plateformes agréées
 * et par Chorus Pro, et intégré au PDF sous le nom factur-x.xml (pièce jointe « Data », métadonnées XMP Factur-X).
 */

export type InvLine = { label: string; quantity: number; unitPrice: number };
export const FACTURX_PROFILE = "EN 16931";
const GUIDELINE = "urn:cen.eu:en16931:2017";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const a2 = (n: number) => n.toFixed(2);
const d102 = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d).replace(/-/g, "");
const digits = (v?: string | null) => (v ?? "").replace(/\D/g, "");
const tag = (name: string, value?: string | null, attrs = "") => (value ? `<ram:${name}${attrs}>${esc(value)}</ram:${name}>` : "");

/** Catégorie TVA selon le régime de l'association : O = hors champ (non assujettie), E = exonérée. */
export function vatCategory(a: Asso) {
  if (a.vatRegime === "NON_ASSUJETTI") return { code: "O", vatex: "VATEX-EU-O" };
  return { code: "E", vatex: a.vatexCode || "VATEX-FR-CGI261-7" };
}

/** Points bloquants avant d'envoyer la facture à une plateforme (contrôles EN 16931 principaux). */
export function einvoiceChecks(inv: Invoice, a: Asso) {
  const out: string[] = [];
  if (digits(a.siren || a.siret).length < 9) out.push("SIREN de l'association manquant (Réglages › Association).");
  if (!a.postalCode || !a.city) out.push("Adresse de l'association incomplète (code postal, ville).");
  if (vatCategory(a).code === "E" && !a.vatNumber) out.push("Régime « exonérée » : le n° de TVA de l'association est exigé par la norme (règle BR-E-02). Sinon choisissez « non assujettie ».");
  if (inv.clientKind && inv.clientKind !== "PARTICULIER" && digits(inv.clientSiren || inv.clientSiret).length < 9) out.push("SIREN du client manquant : mention obligatoire pour un client professionnel à partir de 2026-2027.");
  if (inv.clientKind === "PUBLIC" && digits(inv.clientSiret).length !== 14) out.push("Chorus Pro : le SIRET (14 chiffres) de la collectivité destinataire est obligatoire.");
  return out;
}

/** XML CII (CrossIndustryInvoice D16B) au profil EN 16931. */
export function buildCii(inv: Invoice, a: Asso, opts: { ics?: string; mandateRum?: string | null; debtorIban?: string | null } = {}) {
  const credit = inv.kind === "AVOIR";
  const lines = (JSON.parse(inv.lines) as InvLine[]).map((l) => ({ ...l, unitPrice: Math.abs(l.unitPrice) }));
  const total = Math.abs(inv.total);
  const vat = vatCategory(a);
  const rate = vat.code === "E" ? "<ram:RateApplicablePercent>0</ram:RateApplicablePercent>" : "";
  const exemptText = a.vatMention || (vat.code === "O" ? "Opération non soumise à la TVA" : "TVA non applicable, article 261-7-1° du CGI");
  const nature = inv.operationNature === "BIENS" ? "B1" : inv.operationNature === "MIXTE" ? "M1" : "S1"; // cadre de facturation (BT-23)
  const sellerId = digits(a.siren) || digits(a.siret).slice(0, 9);
  const buyerSiren = digits(inv.clientSiren) || digits(inv.clientSiret).slice(0, 9);
  const buyerLegal = inv.clientKind === "PUBLIC" && digits(inv.clientSiret).length === 14
    ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0009">${digits(inv.clientSiret)}</ram:ID></ram:SpecifiedLegalOrganization>`
    : buyerSiren.length === 9 ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${buyerSiren}</ram:ID></ram:SpecifiedLegalOrganization>` : "";
  const addrLines = (inv.clientAddress ?? "").split(/\n/).map((x) => x.trim()).filter(Boolean);
  const addr = (pc?: string | null, l1?: string | null, l2?: string | null, city?: string | null) =>
    `<ram:PostalTradeAddress>${tag("PostcodeCode", pc)}${tag("LineOne", l1)}${tag("LineTwo", l2)}${tag("CityName", city)}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress>`;
  const debit = inv.paymentMethod === "PRELEVEMENT";
  const means = debit
    ? `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>59</ram:TypeCode>${opts.debtorIban ? `<ram:PayerPartyDebtorFinancialAccount><ram:IBANID>${esc(opts.debtorIban)}</ram:IBANID></ram:PayerPartyDebtorFinancialAccount>` : ""}</ram:SpecifiedTradeSettlementPaymentMeans>`
    : `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>${inv.paymentMethod === "CHEQUE" ? "20" : "58"}</ram:TypeCode>${a.iban && inv.paymentMethod !== "CHEQUE" ? `<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc(a.iban.replace(/\s/g, ""))}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>` : ""}</ram:SpecifiedTradeSettlementPaymentMeans>`;
  const period = inv.period ? (() => { const [y, m] = inv.period!.split("-").map(Number); const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return `<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">${y}${String(m).padStart(2, "0")}01</udt:DateTimeString></ram:StartDateTime><ram:EndDateTime><udt:DateTimeString format="102">${y}${String(m).padStart(2, "0")}${last}</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>`; })() : "";
  const terms = `<ram:SpecifiedTradePaymentTerms><ram:Description>${esc(debit ? "Prélèvement SEPA à l'échéance" : "Paiement à réception, sans escompte")}</ram:Description>${inv.dueDate ? `<ram:DueDateDateTime><udt:DateTimeString format="102">${d102(inv.dueDate)}</udt:DateTimeString></ram:DueDateDateTime>` : ""}${debit && opts.mandateRum ? `<ram:DirectDebitMandateID>${esc(opts.mandateRum)}</ram:DirectDebitMandateID>` : ""}</ram:SpecifiedTradePaymentTerms>`;
  const origin = credit && inv.notes?.match(/(FAC-\d{4}-\d+)/)?.[1];
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>${nature}</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${GUIDELINE}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument><ram:ID>${esc(inv.number ?? "BROUILLON")}</ram:ID><ram:TypeCode>${credit ? "381" : "380"}</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">${d102(inv.issueDate ?? new Date())}</udt:DateTimeString></ram:IssueDateTime>${inv.notes ? `<ram:IncludedNote><ram:Content>${esc(inv.notes)}</ram:Content></ram:IncludedNote>` : ""}<ram:IncludedNote><ram:Content>${esc(exemptText)}</ram:Content><ram:SubjectCode>REG</ram:SubjectCode></ram:IncludedNote></rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>
${lines.map((l, i) => `<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument><ram:SpecifiedTradeProduct><ram:Name>${esc(l.label)}</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${a2(l.unitPrice)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">${l.quantity}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${vat.code}</ram:CategoryCode>${rate}</ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${a2(l.quantity * l.unitPrice)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>`).join("\n")}
<ram:ApplicableHeaderTradeAgreement>${tag("BuyerReference", inv.serviceCode)}<ram:SellerTradeParty><ram:Name>${esc(a.name)}</ram:Name>${sellerId ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${sellerId}</ram:ID></ram:SpecifiedLegalOrganization>` : ""}${addr(a.postalCode, a.address, null, a.city)}${sellerId ? `<ram:URIUniversalCommunication><ram:URIID schemeID="0225">${sellerId}</ram:URIID></ram:URIUniversalCommunication>` : a.email ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(a.email)}</ram:URIID></ram:URIUniversalCommunication>` : ""}${a.vatNumber ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(a.vatNumber.replace(/\s/g, ""))}</ram:ID></ram:SpecifiedTaxRegistration>` : ""}</ram:SellerTradeParty><ram:BuyerTradeParty><ram:Name>${esc(inv.clientName)}</ram:Name>${buyerLegal}${addr(inv.clientPostalCode, addrLines[0], addrLines[1], inv.clientCity)}${buyerSiren.length === 9 ? `<ram:URIUniversalCommunication><ram:URIID schemeID="0225">${buyerSiren}</ram:URIID></ram:URIUniversalCommunication>` : inv.clientEmail ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(inv.clientEmail)}</ram:URIID></ram:URIUniversalCommunication>` : ""}</ram:BuyerTradeParty>${inv.engagementNumber ? `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${esc(inv.engagementNumber)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>` : ""}</ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeDelivery>${inv.deliveryAddress ? `<ram:ShipToTradeParty><ram:Name>${esc(inv.clientName)}</ram:Name><ram:PostalTradeAddress><ram:LineOne>${esc(inv.deliveryAddress)}</ram:LineOne><ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress></ram:ShipToTradeParty>` : ""}</ram:ApplicableHeaderTradeDelivery>
<ram:ApplicableHeaderTradeSettlement>${debit && opts.ics ? `<ram:CreditorReferenceID>${esc(opts.ics)}</ram:CreditorReferenceID>` : ""}${tag("PaymentReference", inv.number)}<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${credit ? "" : means}<ram:ApplicableTradeTax><ram:CalculatedAmount>0.00</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:ExemptionReason>${esc(exemptText)}</ram:ExemptionReason><ram:BasisAmount>${a2(total)}</ram:BasisAmount><ram:CategoryCode>${vat.code}</ram:CategoryCode><ram:ExemptionReasonCode>${vat.vatex}</ram:ExemptionReasonCode>${rate}</ram:ApplicableTradeTax>${period}${credit ? "" : terms}<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${a2(total)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${a2(total)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">0.00</ram:TaxTotalAmount><ram:GrandTotalAmount>${a2(total)}</ram:GrandTotalAmount><ram:DuePayableAmount>${a2(total)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>${origin ? `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${origin}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>` : ""}</ram:ApplicableHeaderTradeSettlement>
</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}

/**
 * Joint le XML au PDF (factur-x.xml, relation « Data ») et ajoute les métadonnées XMP Factur-X.
 * Le PDF n'est pas déclaré PDF/A-3 (polices non incorporées) : pour un dépôt sur une plateforme,
 * envoyer le XML seul (format CII accepté) ou laisser la plateforme produire le Factur-X final.
 */
export async function embedFacturX(pdf: Uint8Array, xml: string, title: string) {
  const doc = await PDFDocument.load(pdf);
  const now = new Date();
  await doc.attach(Buffer.from(xml, "utf-8"), "factur-x.xml", { mimeType: "text/xml", description: "Factur-X invoice", creationDate: now, modificationDate: now, afRelationship: AFRelationship.Data });
  doc.setTitle(title); doc.setProducer("Gestion d'association"); doc.setCreator("Gestion d'association");
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title)}</rdf:li></rdf:Alt></dc:title></rdf:Description>
<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>${FACTURX_PROFILE}</fx:ConformanceLevel></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"><pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>${[["DocumentFileName", "Name of the embedded XML invoice file"], ["DocumentType", "INVOICE"], ["Version", "The actual version of the Factur-X XML schema"], ["ConformanceLevel", "The conformance level of the embedded Factur-X data"]].map(([n, d]) => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${n}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${d}</pdfaProperty:description></rdf:li>`).join("")}</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>
</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
  const meta = doc.context.stream(xmp, { Type: "Metadata", Subtype: "XML" });
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(meta));
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
