"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireMember } from "@/lib/auth";
import { bool, s } from "@/lib/forms";
import { notify } from "@/lib/notify";
import { sendMails } from "@/lib/mail";
import { getAsso } from "@/lib/association";
import { baseUrl } from "@/lib/urls";

export type Res = { error?: string; ok?: string } | null;

/** Peut-on écrire dans ce canal ? (membre du canal ; canaux « annonces » réservés au bureau et aux intervenants) */
async function canPost(channelId: string, user: { id: string; role: string }) {
  const ch = await db.channel.findUnique({ where: { id: channelId }, include: { members: { where: { userId: user.id } } } });
  if (!ch) return null;
  if (!ch.members.length && user.role !== "ADMIN") return null;
  if (ch.adminsOnly && user.role === "ADHERENT") return null;
  return ch;
}

export async function postMessage(channelId: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireMember();
  const body = s(f, "body", 4000);
  if (!body) return null;
  const ch = await canPost(channelId, u);
  if (!ch) return { error: "Vous ne pouvez pas écrire dans ce fil." };
  await db.message.create({ data: { channelId, userId: u.id, body } });
  await db.channelMember.upsert({ where: { channelId_userId: { channelId, userId: u.id } }, update: { lastReadAt: new Date() }, create: { channelId, userId: u.id } });
  const members = await db.channelMember.findMany({ where: { channelId, muted: false }, select: { userId: true } });
  await notify(members.map((m) => m.userId), { type: "MESSAGE", title: `${u.name} · ${ch.name}`, body: body.slice(0, 140), link: `/espace/messages/${channelId}` }, u.id);
  // annonce importante : aussi par e-mail
  if (bool(f, "email") && u.role !== "ADHERENT") {
    const a = await getAsso();
    const users = await db.user.findMany({ where: { id: { in: members.map((m) => m.userId) }, active: true, NOT: { id: u.id } }, select: { email: true } });
    await sendMails(users.map((x) => ({ to: x.email, subject: `${a.shortName || a.name} · ${ch.name}`, text: `${body}\n\n— ${u.name}\n\nRépondre : ${baseUrl()}/espace/messages/${channelId}` })));
  }
  revalidatePath(`/gestion/messages/${channelId}`);
  revalidatePath(`/espace/messages/${channelId}`);
  return { ok: "" };
}

export async function markRead(channelId: string) {
  const u = await requireMember();
  await db.channelMember.updateMany({ where: { channelId, userId: u.id }, data: { lastReadAt: new Date() } });
}

export async function togglePin(messageId: string) {
  const u = await requireMember();
  if (u.role === "ADHERENT") return;
  const m = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (u.role !== "ADMIN" && !(await db.channelMember.findFirst({ where: { channelId: m.channelId, userId: u.id } }))) return; // seulement dans ses propres discussions
  await db.message.update({ where: { id: messageId }, data: { pinned: !m.pinned } });
  revalidatePath(`/gestion/messages/${m.channelId}`);
}

export async function deleteMessage(messageId: string) {
  const u = await requireMember();
  const m = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (m.userId !== u.id && u.role !== "ADMIN") return;
  await db.message.delete({ where: { id: messageId } });
  revalidatePath(`/gestion/messages/${m.channelId}`);
  revalidatePath(`/espace/messages/${m.channelId}`);
}

export async function toggleMute(channelId: string) {
  const u = await requireMember();
  const cm = await db.channelMember.findUnique({ where: { channelId_userId: { channelId, userId: u.id } } });
  if (cm) await db.channelMember.update({ where: { channelId_userId: { channelId, userId: u.id } }, data: { muted: !cm.muted } });
  revalidatePath(`/espace/messages/${channelId}`);
  revalidatePath(`/gestion/messages/${channelId}`);
}

/**
 * Groupe de discussion paramétrable : membres choisis par cours, par rôle ou un à un.
 * Ex. « Bénévoles Téléthon », « Bureau », « Intervenants », « Mercredi + Jeudi ».
 */
export async function saveChannel(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const name = s(f, "name", 80);
  if (!name) return { error: "Nom requis." };
  const data = { name, description: s(f, "description", 300), adminsOnly: bool(f, "adminsOnly"), kind: bool(f, "announce") ? "ANNONCES" : "CUSTOM" };
  const ch = id ? await db.channel.update({ where: { id }, data }) : await db.channel.create({ data });
  const ids = new Set(f.getAll("userId").map(String));
  const groups = f.getAll("groupId").map(String);
  if (groups.length) (await db.user.findMany({ where: { OR: [{ member: { enrollments: { some: { groupId: { in: groups }, status: { in: ["ACTIF", "ESSAI"] } } } } }, { groupsLed: { some: { id: { in: groups } } } }] }, select: { id: true } })).forEach((u) => ids.add(u.id));
  for (const r of f.getAll("role").map(String)) (await db.user.findMany({ where: { active: true, ...(r === "INTERVENANT" ? { OR: [{ role: r }, { teaches: true }] } : { role: r }) }, select: { id: true } })).forEach((u) => ids.add(u.id));
  (await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).forEach((u) => ids.add(u.id));
  if (ids.size) await db.channelMember.createMany({ data: [...ids].map((userId) => ({ channelId: ch.id, userId })), skipDuplicates: true });
  revalidatePath("/gestion/messages");
  if (!id) redirect(`/gestion/messages/${ch.id}`);
  return { ok: "Enregistré." };
}

export async function removeFromChannel(channelId: string, userId: string) {
  await requireAdmin();
  await db.channelMember.deleteMany({ where: { channelId, userId } });
  revalidatePath(`/gestion/messages/${channelId}`);
}

export async function deleteChannel(id: string) {
  await requireAdmin();
  await db.channel.delete({ where: { id } });
  revalidatePath("/gestion/messages");
  redirect("/gestion/messages");
}
