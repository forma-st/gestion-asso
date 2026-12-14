/** Justificatifs suivis pour chaque intervenant ; years : durée de validité calculée depuis la date d'obtention. */
export const CREDENTIALS: Record<string, { label: string; years?: number; required?: boolean; help?: string }> = {
  DIPLOME: { label: "Diplôme de professeur de yoga", required: true, help: "IFY, autre fédération ou école ; copie demandée à la première adhésion IFY" },
  IFY: { label: "Adhésion IFY de la saison", required: true, help: "Valable jusqu'au 30 septembre suivant" },
  ASSURANCE: { label: "Attestation d'assurance RC professionnelle", required: true },
  CARTE_PRO: { label: "Carte professionnelle d'éducateur sportif", years: 5 },
  CERTIFICAT: { label: "Certificat médical", years: 3, help: "Moins de 3 ans, ou QS-SPORT" },
  QS_SPORT: { label: "Questionnaire de santé QS-SPORT", years: 1 },
  CHARTE: { label: "Charte de déontologie IFY signée" },
  PSC1: { label: "Premiers secours (PSC1)" },
  SPORT_SANTE: { label: "Formation sport santé (Prescri'forme, CDOS)", help: "Exigée pour encadrer des personnes sur prescription" },
  FORMATION: { label: "Formation continue, post-formation" },
};
