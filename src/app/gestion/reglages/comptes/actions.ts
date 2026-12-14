"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, revokeSessions } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { sendInvite } from "@/lib/accounts";
import { sendMail } from "@/lib/mail";
import { s } from "@/lib/forms";
import { baseUrl } from "@/lib/urls";

export type Res = { error?: string; ok?: string } | null;
const page = "/gestion/reglages/comptes";
const ROLES = ["ADMIN", "INTERVENANT", "ADHERENT"];

/** Lien « choisir un nouveau mot de passe » envoyé par e-mail (valable 24 h) ; l'ancien mot de passe reste valable d'ici là. */
export async function sendReset(id: string) {
  const me = await requireAdmin();
  const u = await db.user.findUniqueOrThrow({ where: { id } });
  if (!u.passwordHash) { await sendInvite(id, me.name); revalidatePath(page); return; }
  const token = randomBytes(24).toString("base64url");
  await db.user.update({ where: { id }, data: { inviteToken: token, inviteExpires: new Date(Date.now() + 24 * 3600e3) } });
  const a = await getAsso();
  await sendMail({ to: u.email, subject: `${a.name} : choisir un nouveau mot de passe`, text: `Bonjour ${u.name.split(" ")[0]},\n\n${me.name} vous envoie un lien pour choisir un nouveau mot de passe (valable 24 heures) :\n${baseUrl()}/activer/${token}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.\n\n${a.name}` });
  revalidatePath(page);
}

/** Déconnecte la personne de tous ses appareils (téléphone perdu, ordinateur partagé). */
export async function signOutEverywhere(id: string) {
  await requireAdmin();
  await revokeSessions(id);
  revalidatePath(page);
}

/** Retire la double authentification (téléphone perdu) : la personne la réactivera depuis son compte. */
export async function resetTwoFactor(id: string) {
  const me = await requireAdmin();
  if (id === me.id) return;
  await db.user.update({ where: { id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: null } });
  await revokeSessions(id);
  revalidatePath(page);
}

/** Nom, e-mail de connexion, téléphone et accès. */
export async function updateAccount(id: string, _: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const u = await db.user.findUniqueOrThrow({ where: { id } });
  const name = s(f, "name", 120), email = s(f, "email", 200)?.toLowerCase(), role = s(f, "role") ?? u.role;
  if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Nom et e-mail valide requis." };
  if (!ROLES.includes(role)) return { error: "Accès inconnu." };
  if (id === me.id && role !== u.role) return { error: "Vous ne pouvez pas changer votre propre accès." };
  if (email !== u.email && (await db.user.findUnique({ where: { email } }))) return { error: "Cette adresse est déjà utilisée par un autre compte." };
  // « donne aussi des cours » : seulement pour le bureau (un intervenant l'est déjà) ; champ absent = inchangé
  const teaches = f.has("teachesField") ? role === "ADMIN" && f.get("teaches") === "on" : role === "ADMIN" && u.teaches;
  await db.user.update({ where: { id }, data: { name, email, phone: s(f, "phone", 40), role, teaches, ...(role === "ADHERENT" ? { santeAccess: false } : {}) } });
  if (role !== u.role || email !== u.email) await revokeSessions(id); // reconnexion avec les nouveaux droits
  revalidatePath(page);
  revalidatePath("/gestion/reglages");
  return { ok: "Compte enregistré." };
}

export async function setActive(id: string, active: boolean) {
  const me = await requireAdmin();
  if (id === me.id) return;
  await db.user.update({ where: { id }, data: { active } });
  if (!active) await revokeSessions(id);
  revalidatePath(page);
}

/** Compte pour quelqu'un qui n'est ni au bureau ni intervenant (adhérent sans fiche, bénévole…). */
export async function createAccount(_: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const name = s(f, "name", 120), email = s(f, "email", 200)?.toLowerCase(), role = s(f, "role") ?? "ADHERENT";
  if (!name || !email || !ROLES.includes(role)) return { error: "Nom, e-mail et accès requis." };
  if (await db.user.findUnique({ where: { email } })) return { error: "Un compte existe déjà avec cette adresse : cherchez-le dans la liste." };
  const u = await db.user.create({ data: { name, email, role } });
  await sendInvite(u.id, me.name);
  revalidatePath(page);
  return { ok: `Invitation envoyée à ${email}.` };
}
