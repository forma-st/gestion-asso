/**
 * Secours : choisir un nouveau mot de passe sans passer par l'e-mail.
 * Usage : npm run mot-de-passe   (la base visée est celle de DATABASE_URL dans .env)
 * Le mot de passe est saisi sans s'afficher et n'apparaît dans aucun historique.
 */
import { createInterface } from "readline";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { passwordProblem } from "../src/lib/passwords";

const db = new PrismaClient();
function ask(q: string, hidden = false): Promise<string> {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => { if (s.startsWith(q)) process.stdout.write(q); };
    rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write("\n"); done(a.trim()); });
  });
}

(async () => {
  const email = (await ask("E-mail du compte : ")).toLowerCase();
  const u = await db.user.findUnique({ where: { email } });
  if (!u) { console.log("Aucun compte avec cette adresse dans cette base."); return; }
  console.log(`Compte trouvé : ${u.name} (${u.role}${u.active ? "" : ", désactivé"}${u.totpEnabled ? ", double authentification active" : ""}).`);
  const pw = await ask("Nouveau mot de passe : ", true);
  const weak = passwordProblem(pw, u.email);
  if (weak) { console.log(weak); return; }
  if (pw !== (await ask("Une seconde fois : ", true))) { console.log("Les deux saisies sont différentes, rien n'a changé."); return; }
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(pw, 12), active: true, inviteToken: null, inviteExpires: null } });
  await db.rateLimit.deleteMany({ where: { key: { contains: email } } });
  console.log("Mot de passe changé. Vous pouvez vous connecter.");
})().finally(() => db.$disconnect());
