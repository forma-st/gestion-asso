"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { bicOk, ibanOk, normIban } from "@/lib/sepa";
import { createDebitBatch, createTransferBatch, executeBatch, qontoSync, rejectDebit } from "@/lib/bank";

export type Res = { error?: string; ok?: string } | null;
const done = () => { revalidatePath("/gestion/banque"); revalidatePath("/gestion", "layout"); };

/** Référence unique de mandat : RUM-AAAA-0001. */
async function nextRum() {
  const prefix = `RUM-${new Date().getFullYear()}-`;
  const last = await db.sepaMandate.findFirst({ where: { rum: { startsWith: prefix } }, orderBy: { rum: "desc" }, select: { rum: true } });
  return `${prefix}${String((last ? Number(last.rum.slice(prefix.length)) || 0 : 0) + 1).padStart(4, "0")}`;
}

export async function saveMandate(owner: { memberId?: string; clientId?: string }, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const iban = normIban(s(f, "iban", 40) ?? ""), bic = s(f, "bic", 11)?.toUpperCase() ?? null, debtorName = s(f, "debtorName", 70), signed = s(f, "signedAt");
  if (!debtorName) return { error: "Nom du titulaire du compte requis." };
  if (!ibanOk(iban)) return { error: "IBAN invalide (vérifiez la saisie)." };
  if (bic && !bicOk(bic)) return { error: "BIC invalide (8 ou 11 caractères)." };
  if (!dayOk(signed)) return { error: "Date de signature du mandat requise." };
  // un seul mandat actif par payeur : l'ancien est révoqué (changement de compte)
  await db.sepaMandate.updateMany({ where: { status: "ACTIF", ...(owner.memberId ? { memberId: owner.memberId } : { clientId: owner.clientId }) }, data: { status: "REVOQUE" } });
  const m = await db.sepaMandate.create({ data: { rum: s(f, "rum", 35) ?? await nextRum(), ...owner, debtorName, iban, bic, signedAt: fromParis(signed!), recurrent: !bool(f, "oneOff"), notes: s(f, "notes", 500) } });
  // échéances déjà prévues en prélèvement : rattachées au nouveau mandat
  if (owner.memberId) await db.payment.updateMany({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, OR: [{ memberId: owner.memberId }, { membership: { memberId: owner.memberId } }, { invoice: { memberId: owner.memberId } }] }, data: { mandateId: m.id } });
  if (owner.clientId) await db.payment.updateMany({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, invoice: { clientId: owner.clientId } }, data: { mandateId: m.id } });
  revalidatePath(owner.memberId ? `/gestion/adherents/${owner.memberId}` : `/gestion/clients/${owner.clientId}`);
  done();
  return { ok: `Mandat ${m.rum} enregistré.` };
}

export async function revokeMandate(id: string) {
  await requireAdmin();
  const m = await db.sepaMandate.update({ where: { id }, data: { status: "REVOQUE" } });
  revalidatePath(m.memberId ? `/gestion/adherents/${m.memberId}` : `/gestion/clients/${m.clientId}`);
  done();
}

export async function prepareDebits(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const d = s(f, "date");
  if (!dayOk(d)) return { error: "Date de prélèvement requise." };
  const ids = f.getAll("pid").map(String);
  const r = await createDebitBatch(ids, fromParis(d!, "12:00"));
  done();
  return "error" in r ? { error: r.error } : { ok: r.ok };
}

export async function markBatchExecuted(id: string) { await requireAdmin(); await executeBatch(id, new Date()); done(); }

export async function cancelBatch(id: string) {
  await requireAdmin();
  const b = await db.bankBatch.findUniqueOrThrow({ where: { id } });
  if (b.status !== "PREPAREE") return;
  await db.bankBatch.update({ where: { id }, data: { status: "ANNULEE" } });
  await db.payment.updateMany({ where: { batchId: id }, data: { batchId: null } });
  await db.bankTransfer.updateMany({ where: { batchId: id }, data: { batchId: null, status: "A_PAYER" } });
  done();
}

export async function rejectPayment(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  await rejectDebit(id, s(f, "reason", 120) ?? "Rejet bancaire");
  done();
  return { ok: "Rejet enregistré : l'échéance est de nouveau à régler." };
}

/** Une échéance rejetée peut être représentée dans une prochaine remise. */
export async function retryPayment(id: string) {
  await requireAdmin();
  await db.payment.update({ where: { id }, data: { rejectedAt: null, rejectReason: null, batchId: null } });
  done();
}

export async function addTransfer(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const userId = s(f, "userId");
  const u = userId ? await db.user.findUnique({ where: { id: userId } }) : null;
  const beneficiary = s(f, "beneficiary", 70) ?? u?.name ?? null;
  const iban = normIban(s(f, "iban", 40) ?? u?.iban ?? ""), bic = (s(f, "bic", 11) ?? u?.bic ?? null)?.toUpperCase() ?? null;
  const amount = num(f, "amount"), label = s(f, "label", 140);
  if (!beneficiary || !amount || amount <= 0 || !label) return { error: "Bénéficiaire, montant et motif requis." };
  if (!ibanOk(iban)) return { error: "IBAN du bénéficiaire invalide." };
  if (u && bool(f, "remember")) await db.user.update({ where: { id: u.id }, data: { iban, bic } });
  await db.bankTransfer.create({ data: { beneficiary, iban, bic, amount, label, category: s(f, "category") ?? "604", userId: u?.id ?? null } });
  done();
  return { ok: "Virement ajouté à la liste." };
}

export async function deleteTransfer(id: string) { await requireAdmin(); await db.bankTransfer.deleteMany({ where: { id, status: "A_PAYER" } }); done(); }

export async function prepareTransfers(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const d = s(f, "date");
  if (!dayOk(d)) return { error: "Date d'exécution requise." };
  const r = await createTransferBatch(f.getAll("tid").map(String), fromParis(d!, "12:00"));
  done();
  return "error" in r ? { error: r.error } : { ok: r.ok };
}

export async function syncQonto(_: Res, _f: FormData): Promise<Res> {
  await requireAdmin();
  const r = await qontoSync();
  revalidatePath("/gestion/compta");
  done();
  return "error" in r ? { error: r.error } : { ok: r.ok };
}
