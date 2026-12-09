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
  // bons cadeaux proposés au départ (modifiables dans Gestion › Bons cadeaux)
  await once("bons-cadeaux-v1", async () => {
    if (await db.giftTemplate.count()) return;
    await db.giftTemplate.createMany({ data: [
      { title: "Une séance de yoga", description: "Une séance au choix parmi nos cours, tapis prêté", price: 15, sessions: 1, validityMonths: 6, emoji: "🧘", color: "#3f6f5e", position: 1 },
      { title: "Carte 5 séances", description: "Cinq séances à répartir librement sur nos cours", price: 60, sessions: 5, validityMonths: 12, emoji: "🌿", color: "#6b4f8a", position: 2 },
      { title: "Cours particulier (1 h)", description: "Une séance individuelle adaptée à vos besoins, à domicile ou en salle", price: 50, sessions: 1, validityMonths: 12, mode: "DEMANDE", emoji: "🪷", color: "#b5573b", position: 3 },
    ] });
  });

  // fil d'annonces officiel de l'association
  await once("annonces-v1", async () => {
    if (!(await db.channel.findFirst({ where: { kind: "ANNONCES" } }))) await db.channel.create({ data: { name: "Annonces", kind: "ANNONCES", adminsOnly: true, description: "Les informations officielles du bureau." } });
  });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
