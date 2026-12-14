"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, revokeSessions } from "@/lib/auth";
import { DEFAULT_ASSO, getAsso, syncOfficers, type Asso } from "@/lib/association";
import { bool, dayOk, num, s } from "@/lib/forms";
import { lookupAssociation } from "@/lib/rna";
import { sendInvite } from "@/lib/accounts";
import { fromParis } from "@/lib/format";
import { applyClosure } from "@/lib/sessions";
import { ibanOk, icsOk, normIban } from "@/lib/sepa";

export type Res = { error?: string; ok?: string } | null;

export async function saveAsso(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const cur = await getAsso();
  const next: Asso = { ...cur };
  for (const k of Object.keys(DEFAULT_ASSO) as (keyof Asso)[]) {
    if (typeof DEFAULT_ASSO[k] === "boolean") { if (f.has(`${k}__present`)) (next as Record<string, unknown>)[k] = bool(f, k); }
    else if (f.has(k)) (next as Record<string, unknown>)[k] = s(f, k, 2000) ?? "";
  }
  if (!next.name) return { error: "Le nom de l'association est obligatoire." };
  next.iban = next.iban ? normIban(next.iban) : "";
  next.sepaIcs = next.sepaIcs.replace(/\s/g, "").toUpperCase();
  if (next.iban && !ibanOk(next.iban)) return { error: "IBAN de l'association invalide." };
  if (next.sepaIcs && !icsOk(next.sepaIcs)) return { error: "Identifiant créancier SEPA invalide (format FR12ZZZ123456)." };
  await db.setting.upsert({ where: { key: "asso" }, update: { value: JSON.stringify(next) }, create: { key: "asso", value: JSON.stringify(next) } });
  const logo = f.get("logo");
  if (logo instanceof File && logo.size) {
    if (logo.size > 600_000 || !/^image\/(png|jpeg)$/.test(logo.type)) return { error: "Logo : PNG ou JPEG de moins de 600 Ko." };
    const v = `data:${logo.type};base64,${Buffer.from(await logo.arrayBuffer()).toString("base64")}`;
    await db.setting.upsert({ where: { key: "asso.logo" }, update: { value: v }, create: { key: "asso.logo", value: v } });
  }
  if (bool(f, "removeLogo")) await db.setting.deleteMany({ where: { key: "asso.logo" } });
  revalidatePath("/", "layout");
  return { ok: "Enregistré." };
}

/** Remplissage automatique depuis le RNA / SIREN (données publiques). */
export async function fetchRna(q: string) {
  await requireAdmin();
  return lookupAssociation(q);
}

export async function saveSeason(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const label = s(f, "label", 40), start = s(f, "start"), end = s(f, "end");
  if (!label || !dayOk(start) || !dayOk(end)) return { error: "Indiquez le nom et les dates de la saison." };
  const data = { label, start: fromParis(start!), end: fromParis(end!, "23:59"), openOnline: bool(f, "openOnline"), preOpen: bool(f, "preOpen"), current: bool(f, "current") };
  if (data.current) await db.season.updateMany({ data: { current: false } });
  if (id) await db.season.update({ where: { id }, data }); else await db.season.create({ data });
  revalidatePath("/gestion/reglages");
  return { ok: "Saison enregistrée." };
}

/** Prépare la saison suivante : copie des tarifs et des groupes, préinscriptions ouvertes. */
export async function nextSeason(fromId: string) {
  await requireAdmin();
  const s0 = await db.season.findUniqueOrThrow({ where: { id: fromId }, include: { formulas: true, groups: true } });
  const y1 = s0.start.getFullYear() + 1;
  const ns = await db.season.create({ data: { label: `${y1}-${y1 + 1}`, start: fromParis(`${y1}-09-01`), end: fromParis(`${y1 + 1}-08-31`, "23:59"), preOpen: true, openOnline: false } });
  for (const g of s0.groups) {
    const { id: _id, seasonId: _s, createdAt: _c, ...rest } = g;
    await db.group.create({ data: { ...rest, seasonId: ns.id } });
  }
  const groups = await db.group.findMany({ where: { seasonId: ns.id } });
  for (const fm of s0.formulas) {
    const { id: _id, seasonId: _s, ...rest } = fm;
    const map = (ids: string) => ids.split(",").filter(Boolean).map((gid) => groups.find((g) => g.name === s0.groups.find((x) => x.id === gid)?.name)?.id).filter(Boolean).join(",");
    await db.formula.create({ data: { ...rest, seasonId: ns.id, groupIds: map(fm.groupIds) } });
  }
  revalidatePath("/gestion/reglages");
}

export async function saveFormula(seasonId: string, id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const label = s(f, "label", 120), price = num(f, "price");
  if (!label || price == null || price < 0) return { error: "Indiquez le libellé et le prix." };
  const data = {
    label, price, description: s(f, "description", 600), kind: s(f, "kind", 20) ?? "COTISATION", reduced: bool(f, "reduced"),
    groupIds: f.getAll("groupIds").map(String).filter(Boolean).join(","), maxGroups: Math.max(0, Math.round(num(f, "maxGroups") ?? 1)), sessions: Math.max(1, Math.min(200, Math.round(num(f, "sessions") ?? 10))), publicVisible: bool(f, "publicVisible"), active: true,
  };
  if (id) await db.formula.update({ where: { id }, data }); else await db.formula.create({ data: { ...data, seasonId, position: await db.formula.count({ where: { seasonId } }) } });
  revalidatePath("/gestion/reglages");
  return { ok: "Tarif enregistré." };
}
export async function toggleFormula(id: string) { await requireAdmin(); const x = await db.formula.findUniqueOrThrow({ where: { id } }); await db.formula.update({ where: { id }, data: { active: !x.active } }); revalidatePath("/gestion/reglages"); }

export async function saveClosure(seasonId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const label = s(f, "label", 80), start = s(f, "start"), end = s(f, "end");
  if (!label || !dayOk(start) || !dayOk(end)) return { error: "Indiquez le libellé et les dates." };
  const c = await db.closure.create({ data: { seasonId, label, start: fromParis(start!), end: fromParis(end!, "23:59") } });
  const r = await applyClosure(seasonId, c.start, c.end);
  revalidatePath("/gestion/reglages");
  return { ok: `Fermeture ajoutée${r.count ? ` : ${r.count} séance(s) annulée(s)` : ""}.` };
}
export async function deleteClosure(id: string) { await requireAdmin(); await db.closure.delete({ where: { id } }); revalidatePath("/gestion/reglages"); }

/** Compte du bureau ou d'un intervenant (invitation par e-mail). */
export async function inviteStaff(_: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const email = s(f, "email", 200)?.toLowerCase(), name = s(f, "name", 120);
  const role = ["ADMIN", "ADMIN_COURS"].includes(s(f, "role") ?? "") ? "ADMIN" : "INTERVENANT";
  const teaches = s(f, "role") === "ADMIN_COURS"; // bureau qui donne aussi des cours
  if (!email || !name) return { error: "Nom et e-mail requis." };
  const ex = await db.user.findUnique({ where: { email } });
  const u = ex ? await db.user.update({ where: { id: ex.id }, data: { role, teaches, boardRole: s(f, "boardRole", 60), name } }) : await db.user.create({ data: { email, name, role, teaches, boardRole: s(f, "boardRole", 60), phone: s(f, "phone", 40) } });
  if (!u.passwordHash) await sendInvite(u.id, me.name);
  await syncOfficers();
  revalidatePath("/gestion/reglages");
  return { ok: ex ? "Rôle mis à jour." : `Invitation envoyée à ${email}.` };
}
export async function setUserActive(id: string, active: boolean) {
  const me = await requireAdmin();
  if (id === me.id) return;
  await db.user.update({ where: { id }, data: { active } });
  if (!active) await revokeSessions(id);
  revalidatePath("/gestion/reglages");
}
export async function setUserRole(id: string, role: string) {
  const me = await requireAdmin();
  if (id === me.id || !["ADMIN", "INTERVENANT", "ADHERENT"].includes(role)) return;
  await db.user.update({ where: { id }, data: { role } });
  await revokeSessions(id);
  revalidatePath("/gestion/reglages");
}
export async function resendInvite(id: string) { const me = await requireAdmin(); await sendInvite(id, me.name); revalidatePath("/gestion/reglages"); }

/** Fonction au bureau (présidente, trésorier…) : modifiable pour chacun, y compris soi-même. N'ouvre ni ne retire aucun accès. */
export async function setBoardRole(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const boardRole = s(f, "boardRole", 60);
  await db.user.update({ where: { id }, data: { boardRole } });
  await syncOfficers();
  revalidatePath("/gestion/reglages");
  revalidatePath("/", "layout");
  return { ok: boardRole ? `Fonction : ${boardRole}.` : "Fonction retirée." };
}
