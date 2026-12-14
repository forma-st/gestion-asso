"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { bool, dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { notify } from "@/lib/notify";

export type Res = { error?: string; ok?: string } | null;
const page = "/gestion/materiel";
const CATS = ["TAPIS", "ACCESSOIRE", "SONO", "MOBILIER", "INFORMATIQUE", "AUTRE"];
const day = (f: FormData, k: string) => { const v = s(f, k); return dayOk(v) ? fromParis(v!, "12:00") : null; };
const log = (equipmentId: string, action: string, by: string, detail?: string | null, quantity?: number) => db.equipmentMove.create({ data: { equipmentId, action, byName: by, detail: detail ?? null, quantity: quantity ?? null } });

/** Ajout ou modification d'un lot de matériel ; l'achat peut être passé en dépense (compte 606). */
export async function saveEquipment(id: string | null, _: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const name = s(f, "name", 120);
  const quantity = Math.round(num(f, "quantity") ?? 1);
  if (!name) return { error: "Indiquez le matériel (ex. : Tapis 183 × 61 cm)." };
  if (quantity < 1 || quantity > 10000) return { error: "Quantité entre 1 et 10 000." };
  const unitPrice = num(f, "unitPrice");
  if (unitPrice != null && (unitPrice < 0 || unitPrice > 100000)) return { error: "Prix unitaire invalide." };
  const facilityId = s(f, "facilityId");
  if (facilityId && !(await db.facility.findUnique({ where: { id: facilityId } }))) return { error: "Lieu inconnu." };
  const data = { name, category: CATS.includes(s(f, "category") ?? "") ? s(f, "category")! : "AUTRE", quantity, unitPrice, purchasedAt: day(f, "purchasedAt"), supplier: s(f, "supplier", 120), facilityId, notes: s(f, "notes", 1000) };
  if (id) {
    await db.equipment.update({ where: { id }, data });
    await log(id, "MODIFIE", me.name);
    revalidatePath(page);
    return { ok: "Matériel enregistré." };
  }
  const eq = await db.equipment.create({ data });
  await log(eq.id, "ACHAT", me.name, data.supplier ? `chez ${data.supplier}` : null, quantity);
  if (bool(f, "expense") && unitPrice) {
    const entry = await db.entry.create({ data: { date: data.purchasedAt ?? new Date(), label: `Achat matériel : ${name}${quantity > 1 ? ` (× ${quantity})` : ""}`, amount: -Math.round(unitPrice * quantity * 100) / 100, category: "606", account: s(f, "method") === "ESPECES" ? "CAISSE" : "BANQUE", method: s(f, "method"), reference: `MAT:${eq.id}` } });
    await db.equipment.update({ where: { id: eq.id }, data: { entryId: entry.id } });
  }
  revalidatePath(page);
  return { ok: bool(f, "expense") && unitPrice ? "Matériel ajouté et dépense passée en comptabilité." : "Matériel ajouté." };
}

/** Confier tout ou partie d'un lot à un intervenant, un membre du bureau ou une structure extérieure. */
export async function assignEquipment(id: string, _: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const eq = await db.equipment.findUniqueOrThrow({ where: { id } });
  if (eq.status === "REFORME") return { error: "Ce matériel est réformé." };
  const holderId = s(f, "holderId"), holderName = s(f, "holderName", 120);
  if (!holderId && !holderName) return { error: "Choisissez à qui le confier." };
  const holder = holderId ? await db.user.findFirst({ where: { id: holderId, role: { in: ["ADMIN", "INTERVENANT"] }, active: true } }) : null;
  if (holderId && !holder) return { error: "Personne inconnue." };
  const q = Math.round(num(f, "quantity") ?? eq.quantity);
  if (q < 1 || q > eq.quantity) return { error: `Quantité entre 1 et ${eq.quantity}.` };
  const who = holder?.name ?? holderName!;
  const target = { holderId: holder?.id ?? null, holderName: holder ? null : holderName, dueBack: day(f, "dueBack"), status: "CONFIE" };
  let targetId = id;
  if (q < eq.quantity) {
    // une partie seulement : le lot est scindé, chaque part garde son propre historique
    await db.equipment.update({ where: { id }, data: { quantity: eq.quantity - q } });
    const part = await db.equipment.create({ data: { name: eq.name, category: eq.category, quantity: q, unitPrice: eq.unitPrice, purchasedAt: eq.purchasedAt, supplier: eq.supplier, facilityId: eq.facilityId, notes: eq.notes, ...target } });
    await log(id, "SCINDE", me.name, `confié(s) à ${who}`, q);
    targetId = part.id;
  } else await db.equipment.update({ where: { id }, data: target });
  await log(targetId, "CONFIE", me.name, `à ${who}${target.dueBack ? `, retour prévu le ${new Intl.DateTimeFormat("fr-FR").format(target.dueBack)}` : ""}`, q);
  if (holder && holder.id !== me.id) await notify([holder.id], { type: "TASK", title: `Matériel confié : ${q} × ${eq.name}`, body: "Retrouvez-le dans « Mon matériel ».", link: "/gestion/materiel?mine=1" }, me.id);
  revalidatePath(page);
  return { ok: `${q} × ${eq.name} confié(s) à ${who}.` };
}

/** Retour du matériel (par le bureau ou par la personne qui l'avait) ; il rejoint le lot rangé identique s'il existe. */
export async function returnEquipment(id: string, _: Res, f: FormData): Promise<Res> {
  const me = await requireStaff();
  const eq = await db.equipment.findUniqueOrThrow({ where: { id } });
  if (me.role !== "ADMIN" && eq.holderId !== me.id) return { error: "Seul le bureau ou la personne qui l'a peut le rendre." };
  const facilityId = s(f, "facilityId") ?? eq.facilityId;
  const twin = await db.equipment.findFirst({ where: { id: { not: id }, name: eq.name, status: "DISPONIBLE", facilityId, unitPrice: eq.unitPrice, purchasedAt: eq.purchasedAt } });
  const where = facilityId ? (await db.facility.findUnique({ where: { id: facilityId } }))?.name : null;
  if (twin) {
    await db.equipment.update({ where: { id: twin.id }, data: { quantity: twin.quantity + eq.quantity } });
    await db.equipmentMove.updateMany({ where: { equipmentId: id }, data: { equipmentId: twin.id } });
    await db.equipment.delete({ where: { id } });
    await log(twin.id, "RETOUR", me.name, where ? `rangé(s) : ${where}` : null, eq.quantity);
  } else {
    await db.equipment.update({ where: { id }, data: { holderId: null, holderName: null, dueBack: null, status: "DISPONIBLE", facilityId } });
    await log(id, "RETOUR", me.name, where ? `rangé : ${where}` : null, eq.quantity);
  }
  revalidatePath(page);
  return { ok: "Retour enregistré." };
}

export async function setEquipmentStatus(id: string, status: "DISPONIBLE" | "REPARATION" | "REFORME") {
  const me = await requireAdmin();
  if (!["DISPONIBLE", "REPARATION", "REFORME"].includes(status)) return;
  await db.equipment.update({ where: { id }, data: { status, ...(status !== "DISPONIBLE" ? {} : { holderId: null, holderName: null, dueBack: null }) } });
  await log(id, status === "DISPONIBLE" ? "RANGE" : status, me.name);
  revalidatePath(page);
}

export async function deleteEquipment(id: string) {
  await requireAdmin();
  await db.equipment.delete({ where: { id } }); // la dépense comptable éventuelle est conservée
  revalidatePath(page);
}
