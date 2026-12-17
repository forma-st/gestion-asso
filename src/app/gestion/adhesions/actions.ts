"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { getAsso } from "@/lib/association";
import { addPayment, linesFor, parseLines, refreshMembership, splitInstallments, nextReceiptNumber, type Line } from "@/lib/memberships";
import { syncPaymentEntry } from "@/lib/ledger";
import { sendMails } from "@/lib/mail";
import { baseUrl } from "@/lib/urls";
import { syncGroupChannel } from "@/lib/channels";
import { syncCards } from "@/lib/cards";

export type Res = { error?: string; ok?: string } | null;

/** Remise famille : à partir du 2e membre du foyer adhérent sur la saison. */
async function familyDiscount(memberId: string, seasonId: string, total: number) {
  const m = await db.member.findUnique({ where: { id: memberId } });
  if (!m?.householdId) return 0;
  const others = await db.membership.count({ where: { seasonId, status: { not: "ANNULEE" }, member: { householdId: m.householdId, id: { not: memberId } } } });
  const pct = Number((await getAsso()).familyDiscount) || 0;
  return others > 0 && pct > 0 ? Math.round(total * pct) / 100 : 0;
}

/** Adhésion saisie au bureau : tarifs, cours, règlement immédiat ou échelonné. */
export async function createMembership(memberId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const seasonId = s(f, "seasonId");
  if (!seasonId) return { error: "Choisissez la saison." };
  const formulaIds = f.getAll("formula").map(String);
  if (!formulaIds.length) return { error: "Cochez au moins un tarif." };
  if (await db.membership.findFirst({ where: { memberId, seasonId, status: { not: "ANNULEE" } } })) return { error: "Une adhésion existe déjà pour cette saison : modifiez-la plutôt." };
  const { lines, total } = await linesFor(seasonId, formulaIds);
  const fam = bool(f, "family") ? await familyDiscount(memberId, seasonId, total) : 0;
  const extra = num(f, "discount") ?? 0;
  const discount = Math.min(total, Math.round((fam + extra) * 100) / 100);
  const notes = [fam ? `Remise famille ${fam.toFixed(2)} €` : "", extra ? `Remise : ${s(f, "discountReason") ?? "geste"}` : "", s(f, "notes", 1000) ?? ""].filter(Boolean).join(" · ") || null;
  const m = await db.membership.create({ data: { memberId, seasonId, lines: JSON.stringify(lines), total, discount, notes, status: bool(f, "pre") ? "PREINSCRIPTION" : "EN_ATTENTE", source: "BUREAU", token: randomBytes(18).toString("base64url") } });
  for (const gid of f.getAll("group").map(String)) {
    await db.enrollment.upsert({ where: { memberId_groupId: { memberId, groupId: gid } }, update: { status: "ACTIF" }, create: { memberId, groupId: gid } });
    await syncGroupChannel(gid);
  }
  const r = await payFromForm(m.id, total - discount, f);
  if (r) return r;
  await refreshMembership(m.id);
  revalidatePath(`/gestion/adherents/${memberId}`);
  revalidatePath("/gestion/adhesions");
  return { ok: "Adhésion enregistrée." };
}

/** Lecture du bloc « règlement » (moyen, montant, nb d'échéances, déjà encaissé ?) commun aux formulaires. */
async function payFromForm(membershipId: string, due: number, f: FormData): Promise<Res> {
  const method = s(f, "method");
  if (!method) return null;
  const amount = num(f, "amount") ?? due;
  if (amount <= 0) return null;
  const count = Math.max(1, Math.min(10, num(f, "count") ?? 1));
  const first = s(f, "firstDue");
  const paidNow = bool(f, "paid");
  const ref = s(f, "reference", 80);
  // Pass'Sport : part déduite, remboursée par l'État via Le Compte Asso
  if (bool(f, "passSport")) {
    const ps = Number((await getAsso()).passSport) || 50;
    await addPayment({ membershipId, label: "Pass'Sport", amount: Math.min(ps, amount), method: "PASS_SPORT", reference: s(f, "passSportCode", 40), paidAt: null });
    if (amount - ps <= 0) return null;
    return payRest(membershipId, amount - ps, method, count, first, paidNow, ref);
  }
  return payRest(membershipId, amount, method, count, first, paidNow, ref);
}
async function payRest(membershipId: string, amount: number, method: string, count: number, first: string | null, paidNow: boolean, ref: string | null): Promise<Res> {
  const debit = method === "PRELEVEMENT";
  const parts = splitInstallments(amount, count, dayOk(first) ? fromParis(first!) : new Date(), debit);
  for (const [i, p] of parts.entries()) {
    const now = !debit && paidNow && (i === 0 || method !== "CHEQUE");
    await addPayment({ membershipId, label: parts.length > 1 ? `Échéance ${i + 1}/${parts.length}` : "Adhésion", amount: p.amount, method, reference: ref, dueDate: parts.length > 1 || debit ? p.due : null, paidAt: method === "CHEQUE" ? (i === 0 && paidNow ? new Date() : null) : now ? new Date() : null });
  }
  return null;
}

export async function addMembershipPayment(membershipId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const m = await db.membership.findUnique({ where: { id: membershipId } });
  if (!m) return { error: "Adhésion introuvable." };
  if (!s(f, "method")) return { error: "Choisissez le moyen de paiement." };
  if (m.status === "PREINSCRIPTION") await db.membership.update({ where: { id: m.id }, data: { status: "EN_ATTENTE" } });
  const r = await payFromForm(m.id, m.total - m.discount, f);
  if (r) return r;
  await refreshMembership(m.id);
  revalidatePath(`/gestion/adherents/${m.memberId}`);
  return { ok: "Règlement enregistré." };
}

/** Échéance reçue / chèque encaissé. */
export async function markPaid(paymentId: string) {
  await requireAdmin();
  const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  await db.payment.update({ where: { id: p.id }, data: { paidAt: new Date(), receiptNumber: p.receiptNumber ?? await nextReceiptNumber() } });
  await syncPaymentEntry(p.id);
  if (p.membershipId) await refreshMembership(p.membershipId);
  revalidatePath("/gestion", "layout");
}

export async function deletePayment(paymentId: string) {
  await requireAdmin();
  const p = await db.payment.delete({ where: { id: paymentId } });
  await db.entry.deleteMany({ where: { paymentId } });
  if (p.membershipId) await refreshMembership(p.membershipId);
  revalidatePath("/gestion", "layout");
}

/** Bordereau de remise en banque : chèques et espèces cochés marqués « déposés » le jour même. */
export async function depositPayments(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const ids = f.getAll("pid").map(String);
  if (!ids.length) return { error: "Cochez les règlements remis en banque." };
  const now = new Date();
  for (const id of ids) {
    const p = await db.payment.findUnique({ where: { id } });
    if (!p) continue;
    await db.payment.update({ where: { id }, data: { depositedAt: now, paidAt: p.paidAt ?? now, receiptNumber: p.receiptNumber ?? await nextReceiptNumber() } });
    await syncPaymentEntry(id);
    if (p.membershipId) await refreshMembership(p.membershipId);
  }
  revalidatePath("/gestion/paiements");
  return { ok: `${ids.length} règlement(s) marqué(s) remis en banque.` };
}

export async function cancelMembership(id: string) {
  await requireAdmin();
  const m = await db.membership.update({ where: { id }, data: { status: "ANNULEE" } });
  await syncCards(id);
  revalidatePath(`/gestion/adherents/${m.memberId}`);
  revalidatePath("/gestion/adhesions");
}

/** Validation manuelle (exonération, bénévole, offert…). */
export async function forceValidate(id: string) {
  await requireAdmin();
  const m = await db.membership.update({ where: { id }, data: { status: "VALIDEE", validatedAt: new Date() } });
  await syncCards(id);
  revalidatePath(`/gestion/adherents/${m.memberId}`);
  revalidatePath("/gestion/adhesions");
}

export async function updateLines(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const m = await db.membership.findUniqueOrThrow({ where: { id } });
  const { lines, total } = await linesFor(m.seasonId, f.getAll("formula").map(String));
  const discount = Math.min(total, num(f, "discount") ?? 0);
  await db.membership.update({ where: { id }, data: { lines: JSON.stringify(lines), total, discount } });
  await refreshMembership(id);
  revalidatePath(`/gestion/adherents/${m.memberId}`);
  return { ok: "Adhésion mise à jour." };
}

/** Nouvelle carte de séances (carte terminée, ou passage à la carte) : ajoutée à l'adhésion de la saison, règlement à enregistrer. */
export async function addCard(memberId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const fm = await db.formula.findUnique({ where: { id: s(f, "formulaId") ?? "" } });
  if (!fm || fm.kind !== "CARTE") return { error: "Choisissez une carte." };
  const line: Line = { formulaId: fm.id, label: fm.label, price: fm.price };
  const ms = await db.membership.findFirst({ where: { memberId, seasonId: fm.seasonId, status: { not: "ANNULEE" } }, orderBy: { createdAt: "desc" } });
  if (ms) {
    const lines = [...parseLines(ms.lines), line];
    await db.membership.update({ where: { id: ms.id }, data: { lines: JSON.stringify(lines), total: Math.round((ms.total + fm.price) * 100) / 100, ...(ms.status === "VALIDEE" ? { status: "EN_ATTENTE", validatedAt: null } : {}) } });
    await refreshMembership(ms.id);
  } else {
    // première adhésion de la saison : la part fixe (adhésion annuelle) s'ajoute à la carte
    const fixed = await db.formula.findMany({ where: { seasonId: fm.seasonId, kind: "ADHESION", active: true }, orderBy: { position: "asc" }, take: 1 });
    const lines: Line[] = [...fixed.map((x) => ({ formulaId: x.id, label: x.label, price: x.price })), line];
    const m = await db.membership.create({ data: { memberId, seasonId: fm.seasonId, lines: JSON.stringify(lines), total: Math.round(lines.reduce((a, l) => a + l.price, 0) * 100) / 100, source: "BUREAU", token: randomBytes(18).toString("base64url") } });
    await refreshMembership(m.id);
  }
  revalidatePath(`/gestion/adherents/${memberId}`);
  return { ok: `${fm.label} ajoutée : pensez à enregistrer le règlement.` };
}

/**
 * Renouvellements : pour chaque adhérent validé la saison précédente et pas encore inscrit,
 * crée une préinscription (mêmes cours et tarifs équivalents) et envoie un lien pour confirmer en un clic.
 */
export async function proposeRenewals(seasonId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const target = await db.season.findUniqueOrThrow({ where: { id: seasonId }, include: { formulas: { where: { active: true } }, groups: true } });
  const prev = await db.season.findFirst({ where: { start: { lt: target.start } }, orderBy: { start: "desc" } });
  if (!prev) return { error: "Aucune saison précédente." };
  const a = await getAsso();
  const send = bool(f, "send");
  const olds = await db.membership.findMany({ where: { seasonId: prev.id, status: "VALIDEE", member: { archived: false, memberships: { none: { seasonId } } } }, include: { member: { include: { enrollments: { include: { group: true } } } } } });
  let n = 0;
  const outbox: { to: string; subject: string; text: string }[] = [];
  for (const o of olds) {
    const oldLines = JSON.parse(o.lines) as Line[];
    const fs = target.formulas.filter((fo) => oldLines.some((l) => l.label === fo.label));
    const lines = fs.map((fo) => ({ formulaId: fo.id, label: fo.label, price: fo.price }));
    const total = lines.reduce((x, l) => x + l.price, 0);
    const token = randomBytes(18).toString("base64url");
    await db.membership.create({ data: { memberId: o.memberId, seasonId, status: "PREINSCRIPTION", source: "RENOUVELLEMENT", lines: JSON.stringify(lines), total, token } });
    // places réservées dans les cours équivalents (même nom) de la nouvelle saison
    for (const e of o.member.enrollments.filter((x) => x.group.seasonId === prev.id && x.status === "ACTIF")) {
      const ng = target.groups.find((g) => g.name === e.group.name);
      if (ng) await db.enrollment.upsert({ where: { memberId_groupId: { memberId: o.memberId, groupId: ng.id } }, update: {}, create: { memberId: o.memberId, groupId: ng.id, status: "ESSAI" } });
    }
    n++;
    if (send && o.member.email) {
      outbox.push({ to: o.member.email, subject: `${a.name} : votre réinscription ${target.label}`, text: `Bonjour ${o.member.firstName},\n\nLa saison ${target.label} se prépare ! Votre place est réservée dans vos cours habituels.\n\nConfirmez votre réinscription en un clic (et réglez en ligne ou au prochain cours) :\n${baseUrl()}/renouveler/${token}\n\nMontant proposé : ${total.toFixed(2).replace(".", ",")} €\n\nÀ très bientôt sur le tapis !\n${a.name}` });
    }
  }
  const mailed = (await sendMails(outbox)).filter((r) => r.status !== "ERREUR").length;
  revalidatePath("/gestion/adhesions");
  return { ok: `${n} préinscription(s) créée(s)${send ? `, ${mailed} e-mail(s) envoyé(s)` : ""}.` };
}

/** Relance par e-mail des préinscriptions non confirmées et des adhésions en attente de règlement. */
export async function remindPending(seasonId: string, _s?: Res, _f?: FormData): Promise<Res> {
  await requireAdmin();
  const a = await getAsso();
  const list = await db.membership.findMany({ where: { seasonId, status: { in: ["PREINSCRIPTION", "EN_ATTENTE"] }, member: { email: { not: null } } }, include: { member: true, season: true } });
  const outbox: { to: string; subject: string; text: string }[] = [];
  for (const m of list) {
    const token = m.token ?? randomBytes(18).toString("base64url");
    if (!m.token) await db.membership.update({ where: { id: m.id }, data: { token } });
    outbox.push({ to: m.member.email!, subject: `${a.name} : votre adhésion ${m.season.label}`, text: `Bonjour ${m.member.firstName},\n\n${m.status === "PREINSCRIPTION" ? "Votre réinscription n'est pas encore confirmée." : "Il reste un règlement à finaliser pour votre adhésion."}\n\nTout se fait ici : ${baseUrl()}/renouveler/${token}\n\nMerci !\n${a.name}` });
  }
  await sendMails(outbox);
  revalidatePath("/gestion/adhesions");
  return list.length ? { ok: `${list.length} relance(s) envoyée(s).` } : { ok: "Personne à relancer." };
}
