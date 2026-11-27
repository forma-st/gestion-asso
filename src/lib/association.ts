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
