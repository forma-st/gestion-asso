"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { accountOf } from "@/lib/ledger";

export type Res = { error?: string; ok?: string } | null;
type L = { label: string; quantity: number; unitPrice: number };
const PREFIX: Record<string, string> = { DEVIS: "DEV", FACTURE: "FAC", AVOIR: "AV" };

/** Numérotation chronologique continue, sans trou, par type et par année (obligation légale pour les factures). */
async function nextNumber(kind: string) {
  const prefix = `${PREFIX[kind]}-${new Date().getFullYear()}-`;
  const last = await db.invoice.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" }, select: { number: true } });
  return `${prefix}${String((last?.number ? Number(last.number.slice(prefix.length)) || 0 : 0) + 1).padStart(4, "0")}`;
}

export async function saveInvoice(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const lines: L[] = [];
  for (let i = 0; i < 12; i++) { const label = s(f, `l${i}`, 300); const q = num(f, `q${i}`) ?? 1, p = num(f, `p${i}`); if (label && p != null) lines.push({ label, quantity: q, unitPrice: p }); }
  const clientName = s(f, "clientName", 200), label = s(f, "label", 200);
  if (!clientName || !label || !lines.length) return { error: "Client, objet et au moins une ligne requis." };
  if (id) { const cur = await db.invoice.findUniqueOrThrow({ where: { id } }); if (cur.status !== "BROUILLON") return { error: "Document émis : il n'est plus modifiable (faites un avoir)." }; }
  const total = Math.round(lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0) * 100) / 100;
  const due = s(f, "dueDate");
  const data = { kind: ["DEVIS", "FACTURE", "AVOIR"].includes(s(f, "kind") ?? "") ? s(f, "kind")! : "FACTURE", clientName, clientAddress: s(f, "clientAddress", 500), clientEmail: s(f, "clientEmail", 160), label, lines: JSON.stringify(lines), total, dueDate: dayOk(due) ? fromParis(due!) : null, notes: s(f, "notes", 2000) };
  const inv = id ? await db.invoice.update({ where: { id }, data }) : await db.invoice.create({ data });
  revalidatePath("/gestion/factures");
  if (!id) redirect(`/gestion/factures/${inv.id}`);
  return { ok: "Brouillon enregistré." };
}

/** Émission : attribution du numéro définitif (le document devient non modifiable). */
export async function issueInvoice(id: string) {
  await requireAdmin();
  const inv = await db.invoice.findUniqueOrThrow({ where: { id } });
  if (inv.status !== "BROUILLON") return;
  await db.invoice.update({ where: { id }, data: { status: "EMISE", number: await nextNumber(inv.kind), issueDate: new Date(), dueDate: inv.dueDate ?? (inv.kind === "DEVIS" ? new Date(Date.now() + 30 * 864e5) : new Date(Date.now() + 30 * 864e5)) } });
  revalidatePath(`/gestion/factures/${id}`);
}

export async function setQuoteStatus(id: string, status: "ACCEPTE" | "REFUSE") {
  await requireAdmin();
  await db.invoice.update({ where: { id }, data: { status } });
  revalidatePath(`/gestion/factures/${id}`);
}

/** Devis accepté → facture (brouillon) reprenant les lignes. */
export async function quoteToInvoice(id: string) {
  await requireAdmin();
  const q = await db.invoice.findUniqueOrThrow({ where: { id } });
  const inv = await db.invoice.create({ data: { kind: "FACTURE", clientName: q.clientName, clientAddress: q.clientAddress, clientEmail: q.clientEmail, label: q.label, lines: q.lines, total: q.total, notes: q.number ? `Selon devis ${q.number}` : null } });
  redirect(`/gestion/factures/${inv.id}`);
}

/** Avoir d'annulation d'une facture émise. */
export async function creditNote(id: string) {
  await requireAdmin();
  const f = await db.invoice.findUniqueOrThrow({ where: { id } });
  const lines = (JSON.parse(f.lines) as L[]).map((l) => ({ ...l, unitPrice: -l.unitPrice }));
  const av = await db.invoice.create({ data: { kind: "AVOIR", clientName: f.clientName, clientAddress: f.clientAddress, clientEmail: f.clientEmail, label: `Avoir sur facture ${f.number}`, lines: JSON.stringify(lines), total: -f.total, notes: `Annule la facture ${f.number}` } });
  await db.invoice.update({ where: { id }, data: { status: "ANNULEE" } });
  redirect(`/gestion/factures/${av.id}`);
}

export async function markInvoicePaid(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const inv = await db.invoice.findUniqueOrThrow({ where: { id } });
  const method = s(f, "method") ?? "VIREMENT";
  const paidAt = dayOk(s(f, "paidAt")) ? fromParis(s(f, "paidAt")!) : new Date();
  await db.invoice.update({ where: { id }, data: { status: "PAYEE", paidAt } });
  await db.entry.create({ data: { date: paidAt, label: `Facture ${inv.number} — ${inv.clientName}`, amount: inv.total, category: s(f, "category") ?? "706", account: accountOf(method), method, reference: inv.number, invoiceId: inv.id } });
  revalidatePath(`/gestion/factures/${id}`);
  return { ok: "Paiement enregistré en comptabilité." };
}

export async function deleteDraft(id: string) {
  await requireAdmin();
  await db.invoice.deleteMany({ where: { id, status: "BROUILLON" } });
  redirect("/gestion/factures");
}
