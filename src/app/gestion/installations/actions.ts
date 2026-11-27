"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { deleteStored, storeFile } from "@/lib/storage";

export type Res = { error?: string; ok?: string } | null;

export async function saveFacility(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const name = s(f, "name", 120);
  if (!name) return { error: "Nom obligatoire." };
  const data = { name, address: s(f, "address", 200), city: s(f, "city", 80), owner: s(f, "owner", 120), contactName: s(f, "contactName", 120), contactPhone: s(f, "contactPhone", 30), contactEmail: s(f, "contactEmail", 160), access: s(f, "access", 1000), capacity: num(f, "capacity"), notes: s(f, "notes", 2000) };
  const fac = id ? await db.facility.update({ where: { id }, data }) : await db.facility.create({ data });
  revalidatePath("/gestion/installations");
  if (!id) redirect(`/gestion/installations/${fac.id}`);
  return { ok: "Enregistré." };
}

/** Convention de mise à disposition (mairie, école…) avec le document signé. */
export async function saveAgreement(facilityId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 160), start = s(f, "startDate"), end = s(f, "endDate");
  if (!title || !dayOk(start)) return { error: "Intitulé et date de début requis." };
  let fileUrl: string | null = null;
  const file = f.get("file");
  if (file instanceof File && file.size) { try { fileUrl = await storeFile("conventions", file); } catch (e) { return { error: (e as Error).message }; } }
  const ag = await db.agreement.create({ data: { facilityId, title, startDate: fromParis(start!), endDate: dayOk(end) ? fromParis(end!, "23:59") : null, slots: s(f, "slots", 500), fee: num(f, "fee"), notes: s(f, "notes", 1000), fileUrl } });
  // la convention est aussi rangée dans les documents administratifs
  await db.document.create({ data: { title: `Convention : ${title}`, category: "CONVENTION", date: ag.startDate, expiresAt: ag.endDate, fileUrl, visibility: "BUREAU", notes: `Installation : ${(await db.facility.findUnique({ where: { id: facilityId } }))?.name ?? ""}` } });
  revalidatePath(`/gestion/installations/${facilityId}`);
  return { ok: "Convention enregistrée." };
}

export async function deleteAgreement(id: string) {
  await requireAdmin();
  const a = await db.agreement.delete({ where: { id } });
  if (a.fileUrl && !(await db.document.count({ where: { fileUrl: a.fileUrl } }))) await deleteStored([a.fileUrl]);
  revalidatePath(`/gestion/installations/${a.facilityId}`);
}

export async function toggleFacility(id: string) {
  await requireAdmin();
  const x = await db.facility.findUniqueOrThrow({ where: { id } });
  await db.facility.update({ where: { id }, data: { active: !x.active } });
  revalidatePath("/gestion/installations");
}
