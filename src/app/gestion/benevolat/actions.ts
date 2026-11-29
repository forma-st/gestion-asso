"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";

export type Res = { error?: string; ok?: string } | null;

export async function addHours(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const memberId = s(f, "memberId");
  const m = memberId ? await db.member.findUnique({ where: { id: memberId } }) : null;
  const name = s(f, "name", 120) ?? (m ? `${m.firstName} ${m.lastName}` : null);
  const hours = num(f, "hours"), d = s(f, "date");
  if (!name || !hours || hours <= 0 || !dayOk(d)) return { error: "Bénévole, date et nombre d'heures requis." };
  await db.volunteerHours.create({ data: { name, memberId: m?.id ?? null, eventId: s(f, "eventId"), date: fromParis(d!), hours, activity: s(f, "activity") ?? "ANIMATION", notes: s(f, "notes", 300) } });
  revalidatePath("/gestion/benevolat");
  return { ok: "Heures enregistrées." };
}

export async function deleteHours(id: string) {
  await requireAdmin();
  await db.volunteerHours.delete({ where: { id } });
  revalidatePath("/gestion/benevolat");
}
