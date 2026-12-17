"use server";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { sendMail } from "@/lib/mail";
import { baseUrl } from "@/lib/urls";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";

export type Res = { ok?: string; error?: string } | null;

/** Lien de réinitialisation (valable 1 heure). Même réponse que le compte existe ou non. */
export async function requestReset(_: Res, f: FormData): Promise<Res> {
  const email = String(f.get("email") || "").trim().toLowerCase().slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Saisissez l'adresse e-mail de votre compte." };
  const { ip } = await requestInfo();
  const rl = await rateLimit(`reset:${ip}`, 5, 15 * 60e3);
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  // limite aussi par adresse : pas de rafale d'e-mails vers une même personne, même en changeant d'IP
  const rlMail = await rateLimit(`reset:mail:${email}`, 3, 3600e3);
  if (!rlMail.ok) return { ok: "Si un compte existe avec cette adresse, un lien vient d'y être envoyé. Pensez à regarder dans les indésirables." };
  const u = await db.user.findUnique({ where: { email } });
  if (u?.active) {
    // un lien encore valable (invitation, lien du bureau) est réutilisé plutôt qu'écrasé
    const valid = u.inviteToken && u.inviteExpires && u.inviteExpires > new Date(Date.now() + 10 * 60e3);
    const token = valid ? u.inviteToken! : randomBytes(24).toString("base64url");
    if (!valid) await db.user.update({ where: { id: u.id }, data: { inviteToken: token, inviteExpires: new Date(Date.now() + 3600e3) } });
    const a = await getAsso();
    await sendMail({ to: u.email, subject: `${a.name} : choisir un nouveau mot de passe`, text: `Bonjour ${u.name.split(" ")[0]},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure) :\n${baseUrl()}/activer/${token}\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.\n\n${a.name}` });
  }
  return { ok: "Si un compte existe avec cette adresse, un lien vient d'y être envoyé. Pensez à regarder dans les indésirables." };
}
