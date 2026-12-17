"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { deleteStored, storeFile } from "@/lib/storage";

export type Res = { error?: string; ok?: string } | null;
const VIS = ["BUREAU", "INTERVENANTS", "ADHERENTS", "PUBLIC"];

export async function addDocument(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 200);
  const file = f.get("file");
  const link = s(f, "link", 500);
  if (!title) return { error: "Titre requis." };
  if (link && !/^https?:\/\//i.test(link)) return { error: "Le lien doit commencer par https:// ou http://" };
  let fileUrl = link;
  if (file instanceof File && file.size) { try { fileUrl = await storeFile("documents", file); } catch (e) { return { error: (e as Error).message }; } }
  if (!fileUrl) return { error: "Joignez un fichier ou un lien." };
  const d = s(f, "date"), x = s(f, "expiresAt");
  await db.document.create({ data: { title, category: s(f, "category") ?? "AUTRE", visibility: VIS.includes(s(f, "visibility") ?? "") ? s(f, "visibility")! : "BUREAU", date: dayOk(d) ? fromParis(d!) : new Date(), expiresAt: dayOk(x) ? fromParis(x!) : null, notes: s(f, "notes", 1000), fileUrl } });
  revalidatePath("/gestion/documents");
  return { ok: "Document ajouté." };
}

export async function setVisibility(id: string, visibility: string) {
  await requireAdmin();
  if (!VIS.includes(visibility)) return;
  await db.document.update({ where: { id }, data: { visibility } });
  revalidatePath("/gestion/documents");
}

export async function deleteDocument(id: string) {
  await requireAdmin();
  const d = await db.document.delete({ where: { id } });
  if (d.fileUrl && !(await db.agreement.count({ where: { fileUrl: d.fileUrl } }))) await deleteStored([d.fileUrl]);
  revalidatePath("/gestion/documents");
}
