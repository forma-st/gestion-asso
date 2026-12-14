// Prépare la base sport santé : génère son client et crée ses tables.
// Sans SANTE_DATABASE_URL, utilise le schéma Postgres « sante » de la base principale (essais).
import { execSync } from "node:child_process";
try { process.loadEnvFile(".env"); } catch {} // en local ; sur Vercel les variables sont déjà là
const env = { ...process.env };
if (!env.SANTE_DATABASE_URL && env.DATABASE_URL) {
  const u = new URL(env.DATABASE_URL);
  u.searchParams.set("schema", "sante");
  env.SANTE_DATABASE_URL = u.toString();
}
const run = (c) => execSync(c, { stdio: "inherit", env });
run("npx prisma generate --schema prisma/sante.prisma");
if (process.argv.includes("--push")) run("npx prisma db push --schema prisma/sante.prisma --skip-generate");
