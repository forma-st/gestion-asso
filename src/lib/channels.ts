import { db } from "./db";

/** Fil de discussion du cours : intervenant + adhérents actifs ayant un compte. */
export async function syncGroupChannel(groupId: string) {
  const g = await db.group.findUnique({ where: { id: groupId }, include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { include: { user: true } } } }, channel: true } });
  if (!g) return;
  const ch = g.channel ?? await db.channel.create({ data: { name: g.name, kind: "GROUP", groupId } });
  const want = new Set([g.intervenantId, ...g.enrollments.map((e) => e.member.user?.id)].filter((x): x is string => !!x));
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  admins.forEach((a) => want.add(a.id));
  const have = await db.channelMember.findMany({ where: { channelId: ch.id }, select: { userId: true } });
  const missing = [...want].filter((id) => !have.some((h) => h.userId === id));
  if (missing.length) await db.channelMember.createMany({ data: missing.map((userId) => ({ channelId: ch.id, userId })), skipDuplicates: true });
  const extra = have.filter((h) => !want.has(h.userId)).map((h) => h.userId);
  if (extra.length) await db.channelMember.deleteMany({ where: { channelId: ch.id, userId: { in: extra } } });
}
