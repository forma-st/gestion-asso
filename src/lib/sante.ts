import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { redirect } from "next/navigation";
import { PrismaClient } from ".prisma/sante-client";
import { requireStaff } from "@/lib/auth";

/**
 * Sport santé : base séparée (SANTE_DATABASE_URL, hébergeur certifié HDS) et contenu chiffré (SANTE_KEY).
 * Sans SANTE_DATABASE_URL : schéma « sante » de la base principale, réservé aux essais.
 * Référentiel : docs/SPORT-SANTE.md (HAS, décret 2016-1990, carnet Prescri'forme).
 */
function url() {
  if (process.env.SANTE_DATABASE_URL) return process.env.SANTE_DATABASE_URL;
  const u = new URL(process.env.DATABASE_URL!);
  u.searchParams.set("schema", "sante");
  return u.toString();
}
const g = globalThis as unknown as { sante?: PrismaClient };
export const sdb = g.sante ?? new PrismaClient({ datasourceUrl: url() });
if (process.env.NODE_ENV !== "production") g.sante = sdb;

/** Base certifiée HDS déclarée : saisie réelle autorisée. */
export const hdsReady = () => !!process.env.SANTE_DATABASE_URL && process.env.SANTE_HDS === "1";
export const keyReady = () => Buffer.from(process.env.SANTE_KEY ?? "", "base64").length === 32;

const key = () => {
  const k = Buffer.from(process.env.SANTE_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("Clé de chiffrement SANTE_KEY absente ou invalide (32 octets en base64).");
  return k;
};
export function seal(o: unknown) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(o), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(".");
}
export function unseal<T>(s: string): T {
  const [, iv, tag, ct] = s.split(".");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8"));
}

/** Réservé aux encadrants à qui le bureau a ouvert l'accès (le bureau n'y a pas accès d'office). */
export async function requireSante() {
  const u = await requireStaff();
  if (!u.santeAccess) redirect("/gestion?acces=sante");
  return u;
}
export const logAccess = (userId: string, beneficiaryId: string | null, action: string) =>
  sdb.accessLog.create({ data: { userId, beneficiaryId, action } }).catch(() => null);

/* ---------- Données ---------- */

export type Level = 0 | 1 | 2 | 3; // aucune, minime, modérée, sévère
export type Person = {
  firstName: string; lastName: string; birthDate?: string; sex?: "F" | "H"; phone?: string; email?: string; city?: string;
  origin?: string; prescriber?: string; prescriberContact?: string; prescriptionDate?: string; prescriptionMonths?: number;
  pathologies: string[]; conditions?: string; treatments?: string; contraindications?: string;
  limits: { loco: Level; cere: Level; senso: Level };
  goals?: string; notes?: string; consentData?: boolean; consentReport?: boolean; consentBy?: string;
};
export type Assess = {
  qaap?: boolean[]; vigorous?: number; moderate?: number; ricci?: number; stage?: string; pain?: number;
  height?: number; weight?: number; waist?: number; hrRest?: number; spo2?: number;
  tests: Record<string, number | null>; feel?: Record<string, string>; comment?: string;
};
export type Log = { borg?: number; pain?: number; tolerance?: string; incident?: string; note?: string };

export const STATUSES: Record<string, { label: string; color: string }> = {
  CONTACT: { label: "Premier contact", color: "bg-slate-100 text-slate-700" },
  BILAN: { label: "Bilan à faire", color: "bg-amber-100 text-amber-800" },
  EN_COURS: { label: "En programme", color: "bg-emerald-100 text-emerald-800" },
  TERMINE: { label: "Programme terminé", color: "bg-sky-100 text-sky-800" },
  ABANDON: { label: "Arrêt", color: "bg-rose-100 text-rose-700" },
  ORIENTE: { label: "Orienté ailleurs", color: "bg-violet-100 text-violet-800" },
};
export const ORIGINS: Record<string, string> = { PRESCRIPTION: "Prescription médicale", MSS: "Maison Sport-Santé", SPONTANE: "Démarche personnelle", ADHERENT: "Adhérent de l'association" };
export const KINDS: Record<string, string> = { PREALABLE: "Questionnaire préalable", INITIAL: "Bilan initial", M3: "Bilan à 3 mois", M6: "Bilan à 6 mois", AN1: "Bilan à 1 an", FINAL: "Bilan final" };
export const LEVELS = ["Aucune", "Minime", "Modérée", "Sévère"];
export const LIMITS = [
  { k: "loco", label: "Fonctions locomotrices", help: "neuromusculaire, ostéo-articulaire, endurance, force, marche" },
  { k: "cere", label: "Fonctions cérébrales", help: "cognition, langage, anxiété, dépression" },
  { k: "senso", label: "Fonctions sensorielles et douleur", help: "vision, audition, proprioception, douleur" },
] as const;
/** Encadrement selon le niveau de limitation le plus élevé (décret 2016-1990, guide HAS tableau 22). */
export const SUPERVISION = [
  "Éducateur sportif (carte professionnelle) ou certification fédérale : adapté.",
  "Éducateur sportif (carte professionnelle) : adapté. Certification fédérale : possible.",
  "Enseignant en APA ou kinésithérapeute recommandés. Éducateur sportif seulement au sein d'une équipe pluridisciplinaire.",
  "Professionnels de santé uniquement (kinésithérapeute, ergothérapeute, psychomotricien) : orienter.",
];

/** Q-AAP+ (guide HAS) : un seul « oui » oriente vers un avis médical avant de commencer. */
export const QAAP = [
  "Un médecin vous a-t-il déjà dit que vous aviez un problème cardiaque ou une hypertension artérielle ?",
  "Ressentez-vous une douleur à la poitrine au repos, pendant vos activités quotidiennes ou pendant une activité physique ?",
  "Au cours des 12 derniers mois, avez-vous perdu l'équilibre à cause d'un étourdissement, ou perdu connaissance ?",
  "Un médecin vous a-t-il diagnostiqué une autre maladie chronique (autre que cardiaque ou hypertension) ?",
  "Prenez-vous actuellement des médicaments prescrits pour une maladie chronique ?",
  "Avez-vous, ou avez-vous eu dans les 12 derniers mois, un problème d'os, d'articulation, de muscle, de ligament ou de tendon qui pourrait s'aggraver si vous deveniez plus actif ?",
  "Un médecin vous a-t-il dit de ne pratiquer qu'une activité physique encadrée par un professionnel ?",
];
export const STAGES = ["Indétermination : pas d'intention de changer", "Intention : y pense dans les 6 mois", "Préparation : prêt à commencer", "Action : actif depuis moins de 6 mois", "Consolidation : actif depuis plus de 6 mois"];

type Ctx = { sex?: "F" | "H"; age?: number | null; height?: number; weight?: number };
/** Six minutes de marche : valeur théorique et limite inférieure de la normale (Enright, annexes HAS). */
export function tm6Theory(c: Ctx) {
  if (!c.sex || !c.age || !c.height || !c.weight) return null;
  const t = c.sex === "H" ? 7.57 * c.height - 1.76 * c.weight - 5.02 * c.age - 309 : 2.11 * c.height - 2.29 * c.weight - 5.78 * c.age + 667;
  return { theory: Math.round(t), lin: Math.round(t - (c.sex === "H" ? 153 : 139)) };
}
export const TESTS: { k: string; label: string; unit: string; up: boolean; how: string; flag?: (v: number, c: Ctx) => string | null }[] = [
  { k: "tm6", label: "Marche de 6 minutes", unit: "m", up: true, how: "Distance maximale en 6 min, aller-retour entre deux plots à 30 m.",
    flag: (v, c) => { if (v < 150) return "limitation sévère (< 150 m)"; const t = tm6Theory(c); return t && v < t.lin ? `sous la limite basse (${t.lin} m)` : null; } },
  { k: "chair5", label: "5 levers de chaise", unit: "s", up: false, how: "Bras croisés, 5 levers complets le plus vite possible.", flag: (v) => (v >= 15 ? "fragilité (≥ 15 s)" : null) },
  { k: "tug", label: "Timed Up and Go", unit: "s", up: false, how: "Se lever, marcher 3 m, faire demi-tour, revenir s'asseoir.", flag: (v) => (v > 15 ? "trouble de l'équilibre ou de la marche (> 15 s)" : v >= 12 ? "zone limite (12 à 15 s)" : null) },
  { k: "walk4", label: "Vitesse de marche sur 4 m", unit: "s", up: false, how: "Temps pour parcourir 4 m à allure habituelle.", flag: (v) => (v > 5 ? `lente (${(4 / v).toFixed(2)} m/s, < 0,8)` : null) },
  { k: "unipodal", label: "Appui sur un pied", unit: "s", up: true, how: "Pieds nus, meilleur de 3 essais.", flag: (v) => (v < 5 ? "anormal (< 5 s)" : null) },
  { k: "grip", label: "Force de préhension", unit: "kg", up: true, how: "Dynamomètre, main dominante, meilleur de 3 essais.", flag: (v, c) => (c.sex === "H" && v < 27 ? "faible (< 27 kg)" : c.sex === "F" && v < 16 ? "faible (< 16 kg)" : null) },
  { k: "reach", label: "Souplesse assis (sit and reach)", unit: "cm", up: true, how: "Assis jambes tendues, distance doigts-orteils (positive au-delà)." },
  { k: "shoulder", label: "Souplesse des épaules", unit: "cm", up: false, how: "Mains dans le dos, distance entre les doigts." },
];
export const bmi = (h?: number, w?: number) => (h && w ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null);

/** Repères par pathologie : fiches HAS 2022-2025 ; adaptations du yoga déduites de leurs précautions. */
export const PATHOLOGIES: Record<string, { label: string; dose: string; cautions: string[]; yoga: string[] }> = {
  OBESITE: { label: "Obésité", dose: "150 min par semaine d'endurance modérée, puis 200 à 300 min pour stabiliser le poids ; renforcement 2 fois par semaine.", cautions: ["Privilégier les activités en décharge", "Avis médical renforcé si IMC ≥ 35"], yoga: ["Postures debout courtes, appuis au mur ou sur chaise", "Éviter les longues inversions et la charge sur les poignets au début", "Transitions sol-debout aidées"] },
  DIABETE2: { label: "Diabète de type 2", dose: "2 à 3 séances par semaine pendant 3 mois, endurance et renforcement.", cautions: ["Pas d'intensité élevée si glycémie > 2,5 g/L", "Risque d'hypoglycémie sous insuline ou sulfamides : collation à portée", "Rétinopathie : ni blocage respiratoire ni effort en poussée", "Surveiller les pieds"], yoga: ["Pas de rétention de souffle ni de Valsalva", "Tête jamais longtemps sous le cœur en cas de rétinopathie", "Contrôler les pieds nus avant et après la séance"] },
  HTA: { label: "Hypertension artérielle", dose: "2 à 3 séances de 45 à 60 min par semaine, endurance surtout ; gainage modéré possible.", cautions: ["Contre-indication si PAS ≥ 200 ou PAD ≥ 115 mmHg ; prudence au-delà de 180/105", "Hypotension possible après l'effort", "Sous bêtabloquants, se fier au ressenti (Borg) plutôt qu'au pouls"], yoga: ["Pas d'apnée ni de Valsalva, expirations longues", "Inversions limitées ou remplacées (jambes au mur)", "Relevé lent depuis le sol"] },
  BPCO: { label: "BPCO", dose: "3 à 5 séances de 30 à 45 min par semaine pendant 3 mois, en fractionné.", cautions: ["Essoufflement cible 3 à 4 sur l'échelle de Borg CR10", "Oxymètre de pouls à portée", "Stades sévères : réadaptation respiratoire d'abord"], yoga: ["Respiration lèvres pincées, expiration allongée", "Postures d'ouverture thoracique, pas d'apnée", "Fractionner, pauses assises"] },
  ASTHME: { label: "Asthme", dose: "2 à 3 séances par semaine ; le contrôle ventilatoire (yoga, tai-chi) est jugé utile par la HAS.", cautions: ["Pas d'activité si l'asthme n'est pas contrôlé", "Bronchodilatateur à portée, échauffement progressif"], yoga: ["Travail du souffle doux, sans hyperventilation (pas de kapalabhati)", "Salle tempérée et peu poussiéreuse"] },
  CANCER: { label: "Cancer (pendant ou après traitement)", dose: "2 à 3 séances de 45 à 60 min par semaine dès le diagnostic, intensité guidée par le ressenti.", cautions: ["Arrêt temporaire si hémoglobine ≤ 8 g/dL, plaquettes < 50 000/mm³, leucocytes < 1 500/mm³", "Lésions osseuses : pas de charge ni de torsion forcée", "Adapter en cas de lymphœdème, d'épaule limitée ou de stomie"], yoga: ["Bras côté lymphœdème sans appui prolongé", "Pas de compression abdominale en cas de stomie", "Fatigue : séance raccourcie, relaxation"] },
  LOMBALGIE: { label: "Lombalgie chronique", dose: "Activités corps-esprit recommandées (yoga, tai-chi, Pilates).", cautions: ["Douleur modérée sans limitation : éducateur sportif formé adapté", "Progressivité, pas de flexion forcée sous charge"], yoga: ["Mobilisation douce du bassin, renforcement du tronc", "Flexions avant genoux fléchis", "Éviter les postures qui reproduisent la douleur irradiée"] },
  ARTHROSE: { label: "Arthrose", dose: "L'activité physique adaptée est le traitement de première intention.", cautions: ["Pas d'activité sur l'articulation en poussée inflammatoire"], yoga: ["Pas d'appui prolongé sur l'articulation atteinte, supports (coussins, briques)", "Amplitudes progressives, sans douleur"] },
  OSTEOPOROSE: { label: "Ostéoporose", dose: "Exercices en charge et équilibre, pratiqués dans la durée.", cautions: ["Risque de fracture : pas de flexion vertébrale forcée ni de torsion en charge"], yoga: ["Éviter les enroulements forcés (charrue, flexion avant dos rond)", "Privilégier extensions douces, équilibre près d'un appui"] },
  DEPRESSION: { label: "Dépression, anxiété", dose: "2 à 3 séances par semaine ; le yoga et le qi gong ont des bénéfices rapportés.", cautions: ["Hypotension orthostatique possible sous psychotropes"], yoga: ["Cadre régulier et rassurant, relaxation guidée", "Relevé lent après les postures au sol"] },
  CHUTE: { label: "Personne âgée, risque de chute", dose: "Équilibre et renforcement au moins 3 fois par semaine.", cautions: ["Chaise ou mur à portée", "Signaler toute chute récente"], yoga: ["Postures d'équilibre près d'un appui", "Yoga sur chaise possible", "Relevé du sol enseigné et accompagné"] },
  FIBROMYALGIE: { label: "Fibromyalgie", dose: "Activité physique en première ligne (HAS 2025), encadrée si la pratique seule est difficile.", cautions: ["Progressivité, adapter à la fatigue du jour"], yoga: ["Séances courtes, intensité douce", "Relaxation et respiration en fin de séance"] },
};

/** Signaux d'arrêt immédiat de la séance (HAS, « 10 réflexes en or »). */
export const STOP_SIGNS = "Douleur dans la poitrine, essoufflement anormal, palpitations, malaise ou sensation de vertige : arrêt immédiat, appel du 15 si les signes persistent.";

/** Relais locaux (Yvelines) affichés sur le site sport santé. */
export const LOCAL = [
  { name: "Maison Sport-Santé de Rambouillet", role: "Accueil, orientation et bilans pour les habitants du territoire", phone: "01 75 03 41 60", email: "maisonsportsante@rambouillet.fr" },
  { name: "CDOS des Yvelines, pôle sport santé", role: "Réseau Prescri'forme, clubs labellisés et formation des éducateurs", phone: "01 39 07 78 67", email: "sportsante.yvelines@franceolympique.com" },
];
