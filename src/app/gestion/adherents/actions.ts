"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireGroupManager, requireStaff } from "@/lib/auth";
import { bool, dayOk, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { ensureMemberAccount, sendInvite } from "@/lib/accounts";
import { storeFile } from "@/lib/storage";

export type Res = { error?: string; ok?: string } | null;

function memberData(f: FormData) {
  const birth = s(f, "birthDate"), health = s(f, "healthDocAt");
  return {
    firstName: s(f, "firstName", 80) ?? "", lastName: (s(f, "lastName", 80) ?? "").toUpperCase(),
    email: s(f, "email", 160)?.toLowerCase() ?? null, phone: s(f, "phone", 30), gender: s(f, "gender", 10),
    birthDate: dayOk(birth) ? fromParis(birth!) : null,
    address: s(f, "address", 200), postalCode: s(f, "postalCode", 10), city: s(f, "city", 80),
    emergencyName: s(f, "emergencyName", 120), emergencyPhone: s(f, "emergencyPhone", 30),
    guardianName: s(f, "guardianName", 120), guardianPhone: s(f, "guardianPhone", 30),
    imageConsent: bool(f, "imageConsent"), notes: s(f, "notes", 3000), tags: (s(f, "tags", 200) ?? "").split(",").map((t) => t.trim()).filter(Boolean).join(","),
    healthDocAt: dayOk(health) ? fromParis(health!) : null,
  };
}

export async function saveMember(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const d = memberData(f);
  if (!d.firstName || !d.lastName) return { error: "Prénom et nom obligatoires." };
  if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return { error: "E-mail invalide." };
  let memberId = id;
  if (id) await db.member.update({ where: { id }, data: d });
  else {
    const dup = await db.member.findFirst({ where: { firstName: { equals: d.firstName, mode: "insensitive" }, lastName: d.lastName, archived: false } });
    if (dup && !bool(f, "force")) return { error: `${dup.firstName} ${dup.lastName} existe déjà. Cochez « créer quand même » s'il s'agit d'une autre personne.` };
    memberId = (await db.member.create({ data: { ...d, rgpdConsentAt: bool(f, "rgpd") ? new Date() : null } })).id;
  }
  const sameAs = s(f, "householdOf");
  if (sameAs) {
    const o = await db.member.findUnique({ where: { id: sameAs } });
    if (o) { const hh = o.householdId ?? o.id; if (!o.householdId) await db.member.update({ where: { id: o.id }, data: { householdId: hh } }); await db.member.update({ where: { id: memberId! }, data: { householdId: hh } }); }
  }
  const file = f.get("healthFile");
  if (file instanceof File && file.size) {
    try { const url = await storeFile("sante", file); await db.member.update({ where: { id: memberId! }, data: { healthDocUrl: url, healthDocAt: d.healthDocAt ?? new Date() } }); }
    catch (e) { return { error: (e as Error).message }; }
  }
  revalidatePath("/gestion/adherents");
  if (!id) redirect(`/gestion/adherents/${memberId}`);
  return { ok: "Fiche enregistrée." };
}

export async function archiveMember(id: string, archived: boolean) {
  await requireAdmin();
  await db.member.update({ where: { id }, data: { archived } });
  revalidatePath("/gestion/adherents");
}

/** Supprime définitivement une fiche (droit à l'effacement RGPD) : écritures comptables conservées, anonymisées. */
export async function eraseMember(id: string) {
  await requireAdmin();
  await db.payment.updateMany({ where: { memberId: id }, data: { memberId: null } });
  await db.user.deleteMany({ where: { memberId: id, role: "ADHERENT" } });
  await db.member.delete({ where: { id } });
  revalidatePath("/gestion/adherents");
  redirect("/gestion/adherents");
}

export async function inviteMember(id: string): Promise<void> {
  const me = await requireAdmin();
  const u = await ensureMemberAccount(id);
  if (u) await sendInvite(u.id, me.name);
  revalidatePath(`/gestion/adherents/${id}`);
}

export async function enroll(memberId: string, _: Res, f: FormData): Promise<Res> {
  const groupId = s(f, "groupId"); const status = s(f, "status") ?? "ACTIF";
  if (!groupId) return { error: "Choisissez un cours." };
  await requireGroupManager(groupId);
  const g = await db.group.findUnique({ where: { id: groupId }, include: { _count: { select: { enrollments: { where: { status: "ACTIF" } } } } } });
  if (!g) return { error: "Cours introuvable." };
  const full = g.capacity != null && g._count.enrollments >= g.capacity && status === "ACTIF";
  await db.enrollment.upsert({ where: { memberId_groupId: { memberId, groupId } }, update: { status: full ? "ATTENTE" : status }, create: { memberId, groupId, status: full ? "ATTENTE" : status } });
  await syncGroupChannel(groupId);
  revalidatePath(`/gestion/adherents/${memberId}`);
  return { ok: full ? "Cours complet : inscrit(e) en liste d'attente." : "Inscription enregistrée." };
}

export async function setEnrollment(id: string, status: string) {
  if (!["ACTIF", "ESSAI", "ATTENTE", "ARRETE"].includes(status)) return;
  const cur = await db.enrollment.findUniqueOrThrow({ where: { id }, select: { groupId: true } });
  await requireGroupManager(cur.groupId);
  const e = await db.enrollment.update({ where: { id }, data: { status } });
  await syncGroupChannel(e.groupId);
  revalidatePath(`/gestion/adherents/${e.memberId}`);
  revalidatePath(`/gestion/groupes/${e.groupId}`);
}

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

/** Import CSV d'un fichier d'adhérents (Prénom;Nom;E-mail;Téléphone;Naissance;Adresse;CP;Ville). */
export async function importMembers(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choisissez un fichier CSV." };
  const text = (await file.text()).replace(/^﻿/, "");
  const rows = text.split(/\r?\n/).filter((l) => l.trim());
  const sep = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const head = rows[0].toLowerCase().split(sep).map((h) => h.trim().replace(/"/g, ""));
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const ix = { fn: col("prénom", "prenom", "first"), ln: col("nom", "last"), em: col("mail"), ph: col("tél", "tel", "phone", "portable"), bd: col("naissance", "birth"), ad: col("adresse", "address"), cp: col("cp", "postal"), ci: col("ville", "city") };
  if (ix.fn < 0 || ix.ln < 0) return { error: "Colonnes « Prénom » et « Nom » introuvables sur la première ligne." };
  let n = 0, skip = 0;
  for (const r of rows.slice(1)) {
    const c = r.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    const firstName = c[ix.fn], lastName = c[ix.ln]?.toUpperCase();
    if (!firstName || !lastName) { skip++; continue; }
    if (await db.member.findFirst({ where: { firstName: { equals: firstName, mode: "insensitive" }, lastName } })) { skip++; continue; }
    const bd = ix.bd >= 0 ? c[ix.bd] : "";
    const m = bd?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    await db.member.create({ data: { firstName, lastName, email: ix.em >= 0 ? c[ix.em]?.toLowerCase() || null : null, phone: ix.ph >= 0 ? c[ix.ph] || null : null, birthDate: m ? fromParis(`${m[3]}-${m[2]}-${m[1]}`) : null, address: ix.ad >= 0 ? c[ix.ad] || null : null, postalCode: ix.cp >= 0 ? c[ix.cp] || null : null, city: ix.ci >= 0 ? c[ix.ci] || null : null } });
    n++;
  }
  revalidatePath("/gestion/adherents");
  return { ok: `${n} adhérent(s) importé(s)${skip ? `, ${skip} ligne(s) ignorée(s) (doublon ou incomplète)` : ""}.` };
}
