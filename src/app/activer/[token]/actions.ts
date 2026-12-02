"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, homeFor } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwords";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";

/** Activation du compte (lien reçu par e-mail) : l'adhérent ou l'intervenant choisit son mot de passe. */
export async function activate(token: string, _: string | null, f: FormData) {
  const lim = await rateLimit(`activate:${(await requestInfo()).ip}`, 20, 60 * 60e3);
  if (!lim.ok) return tooMany(lim.retryAfter);
  const u = await db.user.findFirst({ where: { inviteToken: token, inviteExpires: { gt: new Date() }, active: true } });
  if (!u) return "Ce lien n'est plus valide : demandez-en un nouveau à l'association.";
  const password = String(f.get("password") || "");
  if (password !== String(f.get("confirm") || "")) return "Les deux mots de passe ne correspondent pas.";
  const weak = passwordProblem(password, u.email);
  if (weak) return weak;
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(password, 12), inviteToken: null, inviteExpires: null, sessionVersion: { increment: 1 } } });
  // vérification en deux étapes activée : le lien reçu par e-mail ne suffit pas, il faut se connecter avec le code
  if (u.totpEnabled) return "OK_2FA";
  await createSession(u.id);
  redirect(homeFor(u.role));
}
