"use server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { createSession, currentUser, revokeSessions } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwords";
import { rateLimit, tooMany } from "@/lib/security";
import { newRecoveryCodes, newTotpSecret, otpauthUrl, verifyTotp } from "@/lib/totp";
import { getAsso } from "@/lib/association";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

type Res = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
async function requireUser() { const u = await currentUser(); if (!u) redirect("/connexion"); return u; }

export async function changePassword(_: Res, f: FormData): Promise<Res> {
  const u = await requireUser();
  const rl = await rateLimit(`pw:${u.id}`, 10, 15 * 60e3); // pas d'essais en rafale depuis une session volée
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  if (!(await bcrypt.compare(s(f, "current"), u.passwordHash ?? ""))) return { error: "Mot de passe actuel incorrect." };
  const next = s(f, "next");
  const weak = passwordProblem(next, u.email);
  if (weak) return { error: weak };
  if (next !== s(f, "confirm")) return { error: "Les deux mots de passe ne correspondent pas." };
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(next, 12) } });
  // les autres appareils sont déconnectés ; cette session est renouvelée
  await revokeSessions(u.id);
  await createSession(u.id);
  return { ok: "Mot de passe modifié. Vos autres appareils ont été déconnectés." };
}

/* ---------- Équipe (administrateur) ---------- */

export async function signOutEverywhere(): Promise<Res> {
  const u = await requireUser();
  await revokeSessions(u.id);
  await createSession(u.id);
  return { ok: "Tous vos autres appareils ont été déconnectés." };
}

/** Étape 1 : secret généré (pas encore actif), QR code à scanner. */
export async function startTwoFactor(): Promise<{ qr: string; secret: string } | { error: string }> {
  const u = await requireUser();
  if (u.totpEnabled) return { error: "La vérification en deux étapes est déjà activée." };
  const secret = newTotpSecret();
  await db.user.update({ where: { id: u.id }, data: { totpSecret: secret } });
  const QR = await import("qrcode");
  const qr = await QR.toDataURL(otpauthUrl(secret, u.email, (await getAsso()).name), { margin: 1, width: 220 });
  return { qr, secret };
}

/** Étape 2 : premier code valide = activation, codes de secours affichés une seule fois. */
export async function confirmTwoFactor(code: string): Promise<{ codes: string[] } | { error: string }> {
  const u = await requireUser();
  const lim = await rateLimit(`2fa-setup:${u.id}`, 10, 15 * 60e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  if (!u.totpSecret || !verifyTotp(u.totpSecret, code)) return { error: "Code incorrect : vérifiez l'heure de votre téléphone et réessayez." };
  const { codes, hashes } = newRecoveryCodes();
  await db.user.update({ where: { id: u.id }, data: { totpEnabled: true, recoveryCodes: JSON.stringify(hashes) } });
  await revokeSessions(u.id);
  await createSession(u.id);
  return { codes };
}

export async function disableTwoFactor(_: Res, f: FormData): Promise<Res> {
  const u = await requireUser();
  const rl = await rateLimit(`pw:${u.id}`, 10, 15 * 60e3);
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  if (!(await bcrypt.compare(s(f, "password"), u.passwordHash ?? ""))) return { error: "Mot de passe incorrect." };
  await db.user.update({ where: { id: u.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: null } });
  revalidatePath("/espace/profil");
  return { ok: "Vérification en deux étapes désactivée." };
}

/** Déconnecte un utilisateur de tous ses appareils (vue des accès). */