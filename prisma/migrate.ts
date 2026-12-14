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

  // bibliothèque de départ (sans dessins : à compléter par les intervenants)
  await once("postures-v1", async () => {
    if (await db.posture.count()) return;
    const P: [string, string, string, string?][] = [
      ["Montagne", "Tadasana", "DEBOUT"], ["Arbre", "Vrksasana", "DEBOUT", "Équilibre : près d'un mur si risque de chute"],
      ["Guerrier I", "Virabhadrasana I", "DEBOUT"], ["Guerrier II", "Virabhadrasana II", "DEBOUT"], ["Triangle", "Trikonasana", "DEBOUT"],
      ["Chaise", "Utkatasana", "DEBOUT", "Genoux douloureux : amplitude réduite"], ["Flexion avant debout", "Uttanasana", "DEBOUT", "Ostéoporose, lombalgie : genoux fléchis, dos long ; HTA : pas de maintien prolongé tête en bas"],
      ["Chien tête en bas", "Adho Mukha Svanasana", "INVERSION", "HTA non contrôlée, glaucome, rétinopathie : remplacer par la version au mur"],
      ["Chat-vache", "Marjaryasana-Bitilasana", "ASSISE"], ["Enfant", "Balasana", "ASSISE", "Genoux : coussin sous les fesses"],
      ["Bâton", "Dandasana", "ASSISE"], ["Pince assise", "Paschimottanasana", "ASSISE", "Ostéoporose : pas d'enroulement forcé du dos"],
      ["Torsion assise", "Ardha Matsyendrasana", "TORSION", "Ostéoporose, hernie : amplitude douce"],
      ["Cobra", "Bhujangasana", "ALLONGEE"], ["Sauterelle", "Salabhasana", "ALLONGEE"], ["Pont", "Setu Bandha Sarvangasana", "ALLONGEE"],
      ["Chandelle", "Sarvangasana", "INVERSION", "Contre-indiquée : cervicales, HTA, glaucome, ostéoporose"], ["Jambes au mur", "Viparita Karani", "INVERSION"],
      ["Respiration complète", "", "RESPIRATION"], ["Respiration alternée", "Nadi Shodhana", "RESPIRATION"], ["Respiration victorieuse", "Ujjayi", "RESPIRATION"],
      ["Relaxation finale", "Savasana", "RELAXATION"],
    ];
    await db.posture.createMany({ data: P.map(([name, sanskrit, family, cautions]) => ({ name, sanskrit: sanskrit || null, family, cautions: cautions ?? null })) });
  });

  // fil d'annonces officiel de l'association
  await once("annonces-v1", async () => {
    if (!(await db.channel.findFirst({ where: { kind: "ANNONCES" } }))) await db.channel.create({ data: { name: "Annonces", kind: "ANNONCES", adminsOnly: true, description: "Les informations officielles du bureau." } });
  });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
