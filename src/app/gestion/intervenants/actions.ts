"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { deleteStored, storeFile } from "@/lib/storage";
import { CREDENTIALS } from "./kinds";

export type Res = { error?: string; ok?: string } | null;

/** Le bureau gère tous les intervenants ; un intervenant, ses propres justificatifs. */
async function allowed(userId: string) {
  const u = await requireStaff();
  if (u.role !== "ADMIN" && u.id !== userId) throw new Error("Réservé au bureau.");
  return u;
}

export async function addCredential(userId: string, _: Res, f: FormData): Promise<Res> {
  await allowed(userId);
  const kind = s(f, "kind") ?? "";
  const def = CREDENTIALS[kind];
  if (!def) return { error: "Type de justificatif inconnu." };
  const issued = s(f, "issuedAt"), exp = s(f, "expiresAt");
  let expiresAt = dayOk(exp) ? fromParis(exp!, "12:00") : null;
  if (!expiresAt && def.years && dayOk(issued)) { expiresAt = fromParis(issued!, "12:00"); expiresAt.setFullYear(expiresAt.getFullYear() + def.years); }
  try {
    const file = f.get("file");
    const fileUrl = file instanceof File && file.size ? await storeFile("intervenants", file) : null;
    await db.credential.create({ data: { userId, kind, title: s(f, "title", 200) ?? def.label, number: s(f, "number", 80), issuedAt: dayOk(issued) ? fromParis(issued!, "12:00") : null, expiresAt, amount: num(f, "amount"), fileUrl, notes: s(f, "notes", 1000) } });
  } catch (e) { return { error: (e as Error).message }; }
  revalidatePath("/gestion/intervenants");
  return { ok: "Justificatif ajouté." };
}

export async function deleteCredential(id: string) {
  const c = await db.credential.findUniqueOrThrow({ where: { id } });
  await allowed(c.userId);
  await db.credential.delete({ where: { id } });
  await deleteStored([c.fileUrl]);
  revalidatePath("/gestion/intervenants");
}
