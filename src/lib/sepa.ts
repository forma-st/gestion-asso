/**
 * Fichiers bancaires SEPA (norme ISO 20022) à déposer dans la banque en ligne de l'association :
 * - prélèvements SEPA Core : pain.008.001.08 (version recommandée par le CFONB) ;
 * - virements groupés : pain.001.001.09.
 * Aucune adresse postale n'est transmise (autorisé, et évite les rejets « adresse non structurée » depuis nov. 2026).
 */

/** IBAN normalisé (sans espaces, majuscules). */
export const normIban = (v: string) => v.replace(/\s+/g, "").toUpperCase();

/** Contrôle de la clé IBAN (modulo 97). */
export function ibanOk(v: string) {
  const iban = normIban(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const r = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const d of r) m = (m * 10 + Number(d)) % 97;
  return m === 1;
}

export const bicOk = (v: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.replace(/\s/g, "").toUpperCase());

/** Identifiant créancier SEPA français : FR + clé + code activité (3) + 6 caractères. */
export const icsOk = (v: string) => /^FR\d{2}[A-Z0-9]{3}[A-Z0-9]{6}$/.test(v.replace(/\s/g, "").toUpperCase());

/** IBAN affiché masqué (FR76 •••• •••• 1234). */
export const maskIban = (v: string) => { const i = normIban(v); return `${i.slice(0, 4)} •••• •••• ${i.slice(-4)}`; };

/** Jeu de caractères SEPA (latin de base) : accents retirés, caractères interdits remplacés. */
export function sepaText(v: string, max = 140) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’‘]/g, "'").replace(/&/g, "+").replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || "-";
}
/** Identifiants (MsgId, EndToEndId, RUM) : 35 caractères, sans espace. */
export const sepaId = (v: string) => sepaText(v, 35).replace(/ /g, "");

const amt = (n: number) => n.toFixed(2);
const isoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const agent = (bic?: string | null) => (bic && bicOk(bic) ? `<FinInstnId><BICFI>${bic.replace(/\s/g, "").toUpperCase()}</BICFI></FinInstnId>` : "<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>");

export type Creditor = { name: string; iban: string; bic?: string | null; ics: string };
export type DebitTx = { endToEndId: string; amount: number; rum: string; signedAt: Date; debtorName: string; iban: string; bic?: string | null; label: string; sequence: "FRST" | "RCUR" | "OOFF" };

/** Remise de prélèvements SEPA Core (pain.008.001.08), un bloc par type de séquence. */
export function painDirectDebit(msgId: string, creditor: Creditor, collectionDate: Date, txs: DebitTx[]) {
  const total = txs.reduce((a, t) => a + t.amount, 0);
  const seqs = (["FRST", "RCUR", "OOFF"] as const).filter((q) => txs.some((t) => t.sequence === q));
  const blocks = seqs.map((q) => {
    const list = txs.filter((t) => t.sequence === q);
    return `<PmtInf><PmtInfId>${sepaId(`${msgId}-${q}`)}</PmtInfId><PmtMtd>DD</PmtMtd><BtchBookg>true</BtchBookg><NbOfTxs>${list.length}</NbOfTxs><CtrlSum>${amt(list.reduce((a, t) => a + t.amount, 0))}</CtrlSum>`
      + `<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${q}</SeqTp></PmtTpInf>`
      + `<ReqdColltnDt>${isoDay(collectionDate)}</ReqdColltnDt><Cdtr><Nm>${sepaText(creditor.name, 70)}</Nm></Cdtr>`
      + `<CdtrAcct><Id><IBAN>${normIban(creditor.iban)}</IBAN></Id></CdtrAcct><CdtrAgt>${agent(creditor.bic)}</CdtrAgt><ChrgBr>SLEV</ChrgBr>`
      + `<CdtrSchmeId><Id><PrvtId><Othr><Id>${creditor.ics.replace(/\s/g, "").toUpperCase()}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>`
      + list.map((t) => `<DrctDbtTxInf><PmtId><EndToEndId>${sepaId(t.endToEndId)}</EndToEndId></PmtId><InstdAmt Ccy="EUR">${amt(t.amount)}</InstdAmt>`
        + `<DrctDbtTx><MndtRltdInf><MndtId>${sepaId(t.rum)}</MndtId><DtOfSgntr>${isoDay(t.signedAt)}</DtOfSgntr></MndtRltdInf></DrctDbtTx>`
        + `<DbtrAgt>${agent(t.bic)}</DbtrAgt><Dbtr><Nm>${sepaText(t.debtorName, 70)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${normIban(t.iban)}</IBAN></Id></DbtrAcct>`
        + `<RmtInf><Ustrd>${sepaText(t.label)}</Ustrd></RmtInf></DrctDbtTxInf>`).join("")
      + `</PmtInf>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><CstmrDrctDbtInitn>`
    + `<GrpHdr><MsgId>${sepaId(msgId)}</MsgId><CreDtTm>${new Date().toISOString().slice(0, 19)}</CreDtTm><NbOfTxs>${txs.length}</NbOfTxs><CtrlSum>${amt(total)}</CtrlSum><InitgPty><Nm>${sepaText(creditor.name, 70)}</Nm></InitgPty></GrpHdr>`
    + blocks + `</CstmrDrctDbtInitn></Document>\n`;
}

export type Debtor = { name: string; iban: string; bic?: string | null };
export type TransferTx = { endToEndId: string; amount: number; name: string; iban: string; bic?: string | null; label: string };

/** Virements SEPA groupés (pain.001.001.09). */
export function painCreditTransfer(msgId: string, debtor: Debtor, executionDate: Date, txs: TransferTx[]) {
  const total = txs.reduce((a, t) => a + t.amount, 0);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><CstmrCdtTrfInitn>`
    + `<GrpHdr><MsgId>${sepaId(msgId)}</MsgId><CreDtTm>${new Date().toISOString().slice(0, 19)}</CreDtTm><NbOfTxs>${txs.length}</NbOfTxs><CtrlSum>${amt(total)}</CtrlSum><InitgPty><Nm>${sepaText(debtor.name, 70)}</Nm></InitgPty></GrpHdr>`
    + `<PmtInf><PmtInfId>${sepaId(`${msgId}-1`)}</PmtInfId><PmtMtd>TRF</PmtMtd><BtchBookg>true</BtchBookg><NbOfTxs>${txs.length}</NbOfTxs><CtrlSum>${amt(total)}</CtrlSum>`
    + `<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf><ReqdExctnDt><Dt>${isoDay(executionDate)}</Dt></ReqdExctnDt>`
    + `<Dbtr><Nm>${sepaText(debtor.name, 70)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${normIban(debtor.iban)}</IBAN></Id></DbtrAcct><DbtrAgt>${agent(debtor.bic)}</DbtrAgt><ChrgBr>SLEV</ChrgBr>`
    + txs.map((t) => `<CdtTrfTxInf><PmtId><EndToEndId>${sepaId(t.endToEndId)}</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">${amt(t.amount)}</InstdAmt></Amt>`
      + (t.bic && bicOk(t.bic) ? `<CdtrAgt>${agent(t.bic)}</CdtrAgt>` : "")
      + `<Cdtr><Nm>${sepaText(t.name, 70)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${normIban(t.iban)}</IBAN></Id></CdtrAcct><RmtInf><Ustrd>${sepaText(t.label)}</Ustrd></RmtInf></CdtTrfTxInf>`).join("")
    + `</PmtInf></CstmrCdtTrfInitn></Document>\n`;
}
