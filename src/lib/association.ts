import { cache } from "react";
import { db } from "./db";

/** Fiche de l'association (Réglages) : en-tête des documents, mentions légales, site. */
export type Asso = {
  name: string; shortName: string; tagline: string; rna: string; siren: string; siret: string;
  address: string; postalCode: string; city: string; email: string; phone: string; website: string;
  president: string; treasurer: string; iban: string; bic: string; objet: string;
  taxDeductible: boolean;   // habilitée à délivrer des reçus fiscaux (intérêt général)
  vatMention: string;        // mention TVA sur les factures
  helloassoSlug: string;     // organisation sur HelloAsso
  familyDiscount: string;    // % de remise à partir du 2e membre d'un même foyer
  passSport: string;         // montant du Pass'Sport déduit
  healthRule: string;        // CERTIFICAT | QUESTIONNAIRE (règle de la fédération)
  healthYears: string;       // validité du certificat en années
  memberCharter: string;     // règlement intérieur / engagement affiché à l'adhésion
  // facturation électronique (réforme 2026-2027) et TVA
  vatRegime: string;         // NON_ASSUJETTI | EXONERE (assujettie, opérations exonérées) | ASSUJETTI
  vatNumber: string;         // n° de TVA intracommunautaire (si assujettie)
  vatexCode: string;         // motif d'exonération dans le XML (VATEX-EU-O, VATEX-FR-CGI261-7, VATEX-EU-132-1M…)
  lucrativeThreshold: string; // seuil des recettes lucratives accessoires (franchise des impôts commerciaux)
  lucrativeCategories: string; // comptes de recettes considérés comme lucratifs (séparés par des virgules)
  einvoicePlatform: string;  // plateforme agréée (PA) choisie, le cas échéant
  // banque
  sepaIcs: string;           // identifiant créancier SEPA (prélèvements)
  sepaPrenotifDays: string;  // délai de prénotification des prélèvements (jours)
  // agenda
  agendaPublic: boolean;     // flux .ics public (cours et événements publics)
  agendaMembersAll: boolean; // les adhérents voient tous les cours de l'asso dans leur agenda (sinon : les leurs)
  // relances et bénévolat
  autoReminders: boolean;    // relances automatiques (factures en retard, adhésions non finalisées)
  volunteerRate: string;     // taux horaire de valorisation du bénévolat (€)
  // mini-site
  siteColor: string; siteAccent: string; heroTitle: string; heroText: string; heroImage: string;
  siteEnabled: boolean; showPrices: boolean; showPlanning: boolean;
  instagram: string; facebook: string;
};

export const DEFAULT_ASSO: Asso = {
  name: "Mon association", shortName: "", tagline: "Yoga pour tous", rna: "", siren: "", siret: "",
  address: "", postalCode: "", city: "", email: "", phone: "", website: "", president: "", treasurer: "", iban: "", bic: "",
  objet: "", taxDeductible: false, vatMention: "TVA non applicable, article 261-7-1° du CGI", helloassoSlug: "",
  familyDiscount: "10", passSport: "50", healthRule: "QUESTIONNAIRE", healthYears: "3",
  vatRegime: "NON_ASSUJETTI", vatNumber: "", vatexCode: "VATEX-EU-O", lucrativeThreshold: "81051", lucrativeCategories: "706,707", einvoicePlatform: "",
  sepaIcs: "", sepaPrenotifDays: "14", agendaPublic: true, agendaMembersAll: false, autoReminders: true, volunteerRate: "",
  memberCharter: "Je m'engage à respecter le règlement intérieur de l'association et à signaler toute contre-indication à la pratique du yoga.",
  siteColor: "#3f6f5e", siteAccent: "#e8b86d", heroTitle: "Respirez, bougez, partagez", heroText: "Cours de yoga pour tous les niveaux, dans une ambiance bienveillante.",
  heroImage: "", siteEnabled: true, showPrices: true, showPlanning: true, instagram: "", facebook: "",
};

export const getAsso = cache(async (): Promise<Asso> => {
  const row = await db.setting.findUnique({ where: { key: "asso" } });
  return { ...DEFAULT_ASSO, ...(row ? (JSON.parse(row.value) as Partial<Asso>) : {}) };
});

export const getLogo = cache(async (): Promise<string | null> => (await db.setting.findUnique({ where: { key: "asso.logo" } }))?.value || null);

/** Saison en cours (la plus récente marquée « en cours », sinon celle qui contient aujourd'hui). */
export const currentSeason = cache(async () => {
  return (await db.season.findFirst({ where: { current: true }, orderBy: { start: "desc" } }))
    ?? (await db.season.findFirst({ where: { start: { lte: new Date() }, end: { gte: new Date() } } }))
    ?? (await db.season.findFirst({ orderBy: { start: "desc" } }));
});

/** Fonctions au bureau proposées (champ libre : on peut en saisir une autre). Distinct du rôle d'accès « bureau / administrateur ». */
export const BOARD_ROLES = ["Président(e)", "Vice-président(e)", "Trésorier(e)", "Trésorier(e) adjoint(e)", "Secrétaire", "Secrétaire adjoint(e)", "Membre du bureau", "Membre du conseil d'administration"];

/**
 * Les noms du président et du trésorier (signatures des attestations, reçus fiscaux, e-mails) suivent
 * les fonctions déclarées dans l'équipe : la personne active dont la fonction commence par « Président » / « Trésorier ».
 */
export async function syncOfficers() {
  const users = await db.user.findMany({ where: { active: true, boardRole: { not: null } }, select: { name: true, boardRole: true }, orderBy: { createdAt: "asc" } });
  const find = (re: RegExp) => users.find((u) => re.test(u.boardRole ?? ""))?.name;
  const president = find(/^pr[ée]sident/i), treasurer = find(/^tr[ée]sori(er|[èe]re)(?!.*adjoint)/i) ?? find(/^tr[ée]sori/i);
  const row = await db.setting.findUnique({ where: { key: "asso" } });
  const cur = { ...DEFAULT_ASSO, ...(row ? (JSON.parse(row.value) as Partial<Asso>) : {}) };
  // personne n'a plus la fonction : on efface le nom s'il désignait un membre de l'équipe (sinon c'est une saisie manuelle, conservée)
  const staff = new Set((await db.user.findMany({ select: { name: true } })).map((u) => u.name));
  const next = { ...cur, president: president ?? (staff.has(cur.president) ? "" : cur.president), treasurer: treasurer ?? (staff.has(cur.treasurer) ? "" : cur.treasurer) };
  if (next.president === cur.president && next.treasurer === cur.treasurer) return;
  await db.setting.upsert({ where: { key: "asso" }, update: { value: JSON.stringify(next) }, create: { key: "asso", value: JSON.stringify(next) } });
}
