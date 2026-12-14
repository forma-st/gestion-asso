// Génère le client de la base sport santé ; avec --push, met à jour les deux schémas (gestion puis sport santé).
// Les mises à jour passent par la connexion directe : via le pooler (PgBouncer), le search_path « sante »
// resterait collé à la connexion partagée et la mise à jour suivante chercherait les tables au mauvais endroit.
import { execSync } from "node:child_process";
try { process.loadEnvFile(".env"); } catch {} // en local ; sur Vercel les variables sont déjà là

/** Adresse directe (sans pooler) d'une base Neon ou Postgres. */
function direct(url) {
  if (!url) return url;
  const u = new URL(url);
  u.hostname = u.hostname.replace("-pooler.", ".");
  u.searchParams.delete("pgbouncer");
  return u.toString();
}
const main = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || direct(process.env.DATABASE_URL);
function sante(base) {
  if (process.env.SANTE_DATABASE_URL) return direct(process.env.SANTE_DATABASE_URL);
  if (!base) return undefined;
  const u = new URL(base);
  u.searchParams.set("schema", "sante");
  return u.toString();
}
const run = (c, env) => execSync(c, { stdio: "inherit", env: { ...process.env, ...env } });
const santeUrl = sante(main);

run("npx prisma generate --schema prisma/sante.prisma", santeUrl ? { SANTE_DATABASE_URL: santeUrl } : {});
// Une connexion partagée (pooler, base locale « prisma dev ») garde le search_path de la commande précédente :
// on le remet sur « public » avant la base de gestion et après la base santé.
const resetPath = () => main && execSync(`npx prisma db execute --stdin --url "${main}"`, { input: "SET search_path TO public;", stdio: ["pipe", "inherit", "inherit"] });
if (process.argv.includes("--push")) {
  resetPath();
  run("npx prisma db push --skip-generate", { DATABASE_URL: main });
  run("npx prisma db push --schema prisma/sante.prisma --skip-generate", { SANTE_DATABASE_URL: santeUrl });
  resetPath();
}
