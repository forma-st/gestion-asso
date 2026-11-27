import { randomBytes } from "crypto";
import { db } from "./db";
import { sendMail } from "./mail";
import { getAsso } from "./association";
import { baseUrl } from "./urls";

/** Envoie (ou renvoie) le lien d'activation du compte : valable 14 jours. */
export async function sendInvite(userId: string, from?: string) {
  const token = randomBytes(24).toString("base64url");
  const u = await db.user.update({ where: { id: userId }, data: { inviteToken: token, inviteExpires: new Date(Date.now() + 14 * 864e5) } });
  const a = await getAsso();
  const link = `${baseUrl()}/activer/${token}`;
  const role = u.role === "ADMIN" ? "membre du bureau" : u.role === "INTERVENANT" ? "intervenant(e)" : "adhérent(e)";
  await sendMail({ to: u.email, subject: `Votre accès à l'espace de ${a.name}`, text: `Bonjour ${u.name.split(" ")[0]},\n\n${from ? `${from} vous` : "Vous"} a ouvert un accès ${role} à l'espace en ligne de ${a.name} : planning, présences, messages, documents.\n\nChoisissez votre mot de passe ici (lien valable 14 jours) :\n${link}\n\nÀ bientôt !\n${a.name}` });
  return link;
}

/** Compte adhérent relié à une fiche (créé au besoin) ; null si pas d'e-mail. */
export async function ensureMemberAccount(memberId: string) {
  const m = await db.member.findUniqueOrThrow({ where: { id: memberId }, include: { user: true } });
  if (m.user) return m.user;
  if (!m.email) return null;
  const ex = await db.user.findUnique({ where: { email: m.email.toLowerCase() } });
  if (ex) return ex.memberId ? ex : db.user.update({ where: { id: ex.id }, data: { memberId } });
  return db.user.create({ data: { email: m.email.toLowerCase(), name: `${m.firstName} ${m.lastName}`, role: "ADHERENT", memberId, phone: m.phone } });
}
