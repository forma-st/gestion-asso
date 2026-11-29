"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { clientSnapshot, issueInvoiceCore, markInvoicePaidCore, sendInvoiceMail } from "@/lib/invoices";
import { lookupAssociation } from "@/lib/rna";

export type Res = { error?: string; ok?: string } | null;
type L = { label: string; quantity: number; unitPrice: number };
const digits = (v: string | null) => (v ? v.replace(/\D/g, "") || null : null);

export async function saveInvoice(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const lines: L[] = [];
  for (let i = 0; i < 12; i++) { const label = s(f, `l${i}`, 300); const q = num(f, `q${i}`) ?? 1, p = num(f, `p${i}`); if (label && p != null) lines.push({ label, quantity: q, unitPrice: p }); }
  const clientId = s(f, "clientId");
  const snap = (clientId ? await clientSnapshot(clientId) : null) ?? {};
  const clientName = s(f, "clientName", 200) ?? (snap as { clientName?: string }).clientName ?? null, label = s(f, "label", 200);
  if (!clientName || !label || !lines.length) return { error: "Client, objet et au moins une ligne requis." };
  if (id) { const cur = await db.invoice.findUniqueOrThrow({ where: { id } }); if (cur.status !== "BROUILLON") return { error: "Document émis : il n'est plus modifiable (faites un avoir)." }; }
  const total = Math.round(lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0) * 100) / 100;
  const due = s(f, "dueDate");
  const kind = ["DEVIS", "FACTURE", "AVOIR"].includes(s(f, "kind") ?? "") ? s(f, "kind")! : "FACTURE";
  const data = {
    ...snap, clientId: clientId ?? null, kind, clientName, label, lines: JSON.stringify(lines), total, dueDate: dayOk(due) ? fromParis(due!) : null, notes: s(f, "notes", 2000),
    clientAddress: s(f, "clientAddress", 500) ?? (snap as { clientAddress?: string | null }).clientAddress ?? null,
    clientEmail: s(f, "clientEmail", 160) ?? (snap as { clientEmail?: string | null }).clientEmail ?? null,
    clientKind: s(f, "clientKind", 20) ?? (snap as { clientKind?: string }).clientKind ?? null,
    clientSiren: digits(s(f, "clientSiren", 20)) ?? (snap as { clientSiren?: string | null }).clientSiren ?? null,
    clientSiret: digits(s(f, "clientSiret", 20)) ?? (snap as { clientSiret?: string | null }).clientSiret ?? null,
    clientPostalCode: s(f, "clientPostalCode", 10) ?? (snap as { clientPostalCode?: string | null }).clientPostalCode ?? null,
    clientCity: s(f, "clientCity", 80) ?? (snap as { clientCity?: string | null }).clientCity ?? null,
    serviceCode: s(f, "serviceCode", 100) ?? (snap as { serviceCode?: string | null }).serviceCode ?? null,
    engagementNumber: s(f, "engagementNumber", 50) ?? (snap as { engagementNumber?: string | null }).engagementNumber ?? null,
    deliveryAddress: s(f, "deliveryAddress", 300), operationNature: ["SERVICES", "BIENS", "MIXTE"].includes(s(f, "operationNature") ?? "") ? s(f, "operationNature")! : "SERVICES",
    paymentMethod: s(f, "paymentMethod", 20) ?? "VIREMENT",
  };
  const inv = id ? await db.invoice.update({ where: { id }, data }) : await db.invoice.create({ data });
  revalidatePath("/gestion/factures");
  if (!id) redirect(`/gestion/factures/${inv.id}`);
  return { ok: "Brouillon enregistré." };
}

/** Émission : attribution du numéro définitif (le document devient non modifiable). */
export async function issueInvoice(id: string) {
  await requireAdmin();
  await issueInvoiceCore(id);
  revalidatePath(`/gestion/factures/${id}`);
}

export async function setQuoteStatus(id: string, status: "ACCEPTE" | "REFUSE") {
  await requireAdmin();
  await db.invoice.update({ where: { id }, data: { status } });
  revalidatePath(`/gestion/factures/${id}`);
}

/** Devis accepté → facture (brouillon) reprenant les lignes et le client. */
export async function quoteToInvoice(id: string) {
  await requireAdmin();
  const q = await db.invoice.findUniqueOrThrow({ where: { id } });
  const { id: _i, number: _n, status: _s, issueDate: _d, dueDate: _due, paidAt: _p, createdAt: _c, transmission: _t, transmittedAt: _ta, transmissionRef: _tr, remindedAt: _r, period: _pe, contractId: _ct, ...rest } = q;
  const inv = await db.invoice.create({ data: { ...rest, kind: "FACTURE", notes: q.number ? `Selon devis ${q.number}` : null } });
  redirect(`/gestion/factures/${inv.id}`);
}

/** Avoir d'annulation d'une facture émise. */
export async function creditNote(id: string) {
  await requireAdmin();
  const f = await db.invoice.findUniqueOrThrow({ where: { id } });
  const lines = (JSON.parse(f.lines) as L[]).map((l) => ({ ...l, unitPrice: -l.unitPrice }));
  const { id: _i, number: _n, status: _s, issueDate: _d, dueDate: _due, paidAt: _p, createdAt: _c, transmission: _t, transmittedAt: _ta, transmissionRef: _tr, remindedAt: _r, period: _pe, contractId: _ct, ...rest } = f;
  const av = await db.invoice.create({ data: { ...rest, kind: "AVOIR", label: `Avoir sur facture ${f.number}`, lines: JSON.stringify(lines), total: -f.total, notes: `Annule la facture ${f.number}` } });
  await db.invoice.update({ where: { id }, data: { status: "ANNULEE" } });
  await db.payment.deleteMany({ where: { invoiceId: id, paidAt: null, batchId: null } });
  redirect(`/gestion/factures/${av.id}`);
}

export async function markInvoicePaid(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const method = s(f, "method") ?? "VIREMENT";
  const paidAt = dayOk(s(f, "paidAt")) ? fromParis(s(f, "paidAt")!) : new Date();
  await markInvoicePaidCore(id, method, paidAt, s(f, "category") ?? undefined);
  revalidatePath(`/gestion/factures/${id}`);
  return { ok: "Paiement enregistré en comptabilité." };
}

export async function deleteDraft(id: string) {
  await requireAdmin();
  await db.invoice.deleteMany({ where: { id, status: "BROUILLON" } });
  redirect("/gestion/factures");
}

export async function emailInvoice(id: string, _s?: Res, _f?: FormData): Promise<Res> {
  await requireAdmin();
  const r = await sendInvoiceMail(id);
  revalidatePath(`/gestion/factures/${id}`);
  return r.status === "ERREUR" ? { error: r.error ?? "Envoi impossible." } : { ok: r.status === "SIMULE" ? "E-mail simulé (envoi non configuré)." : "Facture envoyée." };
}

/** Suivi de la transmission : dépôt sur Chorus Pro ou sur la plateforme agréée. */
export async function setTransmission(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const t = s(f, "transmission");
  if (!t || !["AUCUNE", "EMAIL", "CHORUS", "PA"].includes(t)) return { error: "Choisissez le canal." };
  await db.invoice.update({ where: { id }, data: { transmission: t, transmittedAt: t === "AUCUNE" ? null : new Date(), transmissionRef: s(f, "ref", 80) } });
  revalidatePath(`/gestion/factures/${id}`);
  return { ok: "Transmission enregistrée." };
}

// ------------------------------------------------------------------ clients

export async function saveClient(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const name = s(f, "name", 200);
  if (!name) return { error: "Le nom du client est obligatoire." };
  const kind = ["PUBLIC", "ENTREPRISE", "ASSOCIATION", "PARTICULIER"].includes(s(f, "kind") ?? "") ? s(f, "kind")! : "ENTREPRISE";
  const siret = digits(s(f, "siret", 20));
  if (siret && siret.length !== 14) return { error: "Le SIRET compte 14 chiffres." };
  const siren = digits(s(f, "siren", 20)) ?? (siret ? siret.slice(0, 9) : null);
  if (siren && siren.length !== 9) return { error: "Le SIREN compte 9 chiffres." };
  if (kind === "PUBLIC" && !siret) return { error: "Pour une collectivité, le SIRET est indispensable (dépôt Chorus Pro)." };
  const data = { name, kind, siren, siret, address: s(f, "address", 300), postalCode: s(f, "postalCode", 10), city: s(f, "city", 80), email: s(f, "email", 160), phone: s(f, "phone", 40), contactName: s(f, "contactName", 120), serviceCode: s(f, "serviceCode", 100), engagementNumber: s(f, "engagementNumber", 50), notes: s(f, "notes", 1000) };
  const c = id ? await db.client.update({ where: { id }, data }) : await db.client.create({ data });
  revalidatePath("/gestion/clients");
  if (!id) redirect(`/gestion/clients/${c.id}`);
  return { ok: "Client enregistré." };
}

export async function archiveClient(id: string, active: boolean) {
  await requireAdmin();
  await db.client.update({ where: { id }, data: { active } });
  revalidatePath("/gestion/clients");
}

/** Recherche dans l'annuaire des entreprises (SIREN / SIRET, données publiques). */
export async function lookupClient(q: string) {
  await requireAdmin();
  return lookupAssociation(q);
}
