"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { getAsso } from "@/lib/association";
import { accountOf } from "@/lib/ledger";
import { sendMail } from "@/lib/mail";
import { receiptPdf } from "@/lib/cerfa";

export type Res = { error?: string; ok?: string } | null;

export async function createReceipt(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const a = await getAsso();
  if (!a.taxDeductible) return { error: "Cochez d'abord « habilitée à délivrer des reçus fiscaux » dans Réglages › Association (intérêt général)." };
  const donorName = s(f, "donorName", 200), amount = num(f, "amount"), d = s(f, "date");
  if (!donorName || !amount || amount <= 0 || !dayOk(d)) return { error: "Donateur, montant et date requis." };
  const date = fromParis(d!);
  const y = date.getFullYear();
  const prefix = `DON-${y}-`;
  const last = await db.donationReceipt.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" } });
  const number = `${prefix}${String((last ? Number(last.number.slice(prefix.length)) || 0 : 0) + 1).padStart(4, "0")}`;
  const method = s(f, "method") ?? "VIREMENT", nature = s(f, "nature") ?? "NUMERAIRE";
  const r = await db.donationReceipt.create({ data: { number, donorName, donorAddress: s(f, "donorAddress", 500), amount, date, method, nature, email: s(f, "email", 160) } });
  // le don en numéraire entre en recette (sauf s'il est déjà en compta) ; l'abandon de frais = dépense + don de même montant
  if (bool(f, "ledger")) {
    if (nature === "ABANDON_FRAIS") {
      await db.entry.createMany({ data: [{ date, label: `Frais engagés par ${donorName} (abandon)`, amount: -amount, category: "625", account: "BANQUE", method: "ABANDON", reference: number, reconciled: true }, { date, label: `Don par abandon de frais — ${donorName}`, amount, category: "7541", account: "BANQUE", method: "ABANDON", reference: number, reconciled: true }] });
    } else if (nature === "NUMERAIRE") await db.entry.create({ data: { date, label: `Don — ${donorName}`, amount, category: "7541", account: accountOf(method), method, reference: number } });
  }
  if (r.email && bool(f, "send")) await sendMail({ to: r.email, subject: `Votre reçu fiscal ${number} — ${a.name}`, text: `Bonjour,\n\nUn grand merci pour votre soutien à ${a.name} !\nVous trouverez ci-joint votre reçu fiscal, à conserver pour votre déclaration de revenus.\n\nBien cordialement,\n${a.treasurer || a.president || a.name}`, attachments: [{ filename: `recu-fiscal-${number}.pdf`, content: await receiptPdf(r.id) }] });
  revalidatePath("/gestion/dons");
  return { ok: `Reçu ${number} créé.` };
}
