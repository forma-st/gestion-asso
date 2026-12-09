"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { billContract, monthLabel } from "@/lib/billing";

export type Res = { error?: string; ok?: string } | null;

export async function saveContract(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const label = s(f, "label", 160), unitPrice = num(f, "unitPrice"), start = s(f, "startDate");
  const payer = s(f, "payer") ?? "";
  const [kind, pid] = payer.split(":");
  if (!label || unitPrice == null || unitPrice < 0 || !dayOk(start)) return { error: "Libellé, prix et date de début requis." };
  if (!pid || !["C", "M"].includes(kind)) return { error: "Choisissez le client ou l'adhérent facturé." };
  const mode = ["SEANCE", "PRESENCE", "FORFAIT"].includes(s(f, "mode") ?? "") ? s(f, "mode")! : "SEANCE";
  const groupId = s(f, "groupId");
  if (mode === "SEANCE" && !groupId) return { error: "Mode « par séance » : choisissez le cours concerné." };
  const end = s(f, "endDate");
  const data = {
    label, unitPrice, mode, groupId, clientId: kind === "C" ? pid : null, memberId: kind === "M" ? pid : null,
    startDate: fromParis(start!), endDate: dayOk(end) ? fromParis(end!, "23:59") : null,
    billingDay: Math.min(28, Math.max(1, Math.round(num(f, "billingDay") ?? 1))), autoIssue: bool(f, "autoIssue"), autoSend: bool(f, "autoSend"),
    paymentMethod: ["VIREMENT", "PRELEVEMENT", "CHEQUE"].includes(s(f, "paymentMethod") ?? "") ? s(f, "paymentMethod")! : "VIREMENT",
    paymentTermsDays: Math.max(0, Math.round(num(f, "paymentTermsDays") ?? 30)), category: s(f, "category") ?? "706", notes: s(f, "notes", 1000), active: true,
  };
  const c = id ? await db.billingContract.update({ where: { id }, data }) : await db.billingContract.create({ data });
  revalidatePath("/gestion/facturation");
  if (!id) redirect(`/gestion/facturation/${c.id}`);
  return { ok: "Contrat enregistré." };
}

export async function toggleContract(id: string) {
  await requireAdmin();
  const c = await db.billingContract.findUniqueOrThrow({ where: { id } });
  await db.billingContract.update({ where: { id }, data: { active: !c.active } });
  revalidatePath("/gestion/facturation");
  revalidatePath(`/gestion/facturation/${id}`);
}

/** Facture tout de suite un mois donné (un contrat, ou tous les contrats actifs). */
export async function billNow(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const period = s(f, "period");
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return { error: "Choisissez le mois." };
  const ids = id ? [id] : (await db.billingContract.findMany({ where: { active: true }, select: { id: true } })).map((c) => c.id);
  const out = { created: 0, skipped: [] as string[] };
  for (const cid of ids) {
    const r = await billContract(cid, period, { rebill: !!id });
    if (r.created) out.created++; else if (id) out.skipped.push(r.reason ?? "");
  }
  revalidatePath("/gestion/facturation");
  if (id) revalidatePath(`/gestion/facturation/${id}`);
  revalidatePath("/gestion/factures");
  return out.created ? { ok: `${out.created} facture(s) créée(s) pour ${monthLabel(period)}.` } : { error: `Aucune facture créée${out.skipped.length ? ` : ${out.skipped.join(", ")}` : " (déjà facturé ou rien à facturer)"}.` };
}

export async function deleteContract(id: string) {
  await requireAdmin();
  if (await db.invoice.count({ where: { contractId: id } })) { await db.billingContract.update({ where: { id }, data: { active: false } }); }
  else await db.billingContract.delete({ where: { id } });
  redirect("/gestion/facturation");
}
