/**
 * Migrations de données exécutées à chaque déploiement (après prisma db push).
 * Chaque bloc ne s'exécute qu'une fois grâce à une clé enregistrée dans Setting.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
async function once(key: string, fn: () => Promise<unknown>) {
  if (await db.setting.findUnique({ where: { key: `migration:${key}` } })) return;
  await fn();
  await db.setting.create({ data: { key: `migration:${key}`, value: new Date().toISOString() } });
  console.log(`migration ${key} ✓`);
}

async function main() {
  // fil d'annonces officiel de l'association
  await once("annonces-v1", async () => {
    if (!(await db.channel.findFirst({ where: { kind: "ANNONCES" } }))) await db.channel.create({ data: { name: "Annonces", kind: "ANNONCES", adminsOnly: true, description: "Les informations officielles du bureau." } });
  });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
