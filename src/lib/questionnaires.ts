// Questionnaires validés du bilan sport santé (liste de monbilansportsante.fr, « Préparer mon bilan »).
// Seuls les questionnaires libres de droits sont reproduits ; les textes sont ceux des versions françaises publiées
// (sources indiquées sur chaque fiche). Les questionnaires sous licence (SF-12, SF-36, MNA…) sont seulement cités.

export type Opt = { label: string; v: number };
export type Item =
  | { id: string; text: string; kind: "choice"; options: Opt[]; optional?: boolean }
  | { id: string; text: string; kind: "number"; unit?: string; min?: number; max?: number; optional?: boolean };
export type Section = { title?: string; help?: string; items: Item[] };
export type Values = Record<string, number | null>;
export type Score = { total: number | null; unit?: string; level: string; detail?: string; alert?: boolean };
export type Questionnaire = {
  code: string; title: string; short: string; purpose: string; minutes: number;
  /** la personne peut le remplir seule (lien envoyé) ou il se fait avec l'encadrant */
  self: boolean;
  source: string; licence: string; intro?: string; numbered?: boolean;
  /** règle de calcul et repères d'interprétation, affichés avec le questionnaire */
  scoring: string;
  sections: Section[];
  score: (a: Values) => Score;
};
export type Restricted = { code: string; title: string; purpose: string; why: string; where: string };

const yn = (yes = 1): Opt[] => [{ label: "Oui", v: yes }, { label: "Non", v: 0 }];
const sum = (a: Values, ids: string[]) => ids.reduce((t, k) => t + (a[k] ?? 0), 0);
const items = (q: Questionnaire) => q.sections.flatMap((s) => s.items);


const scale = (labels: string[], start = 0): Opt[] => labels.map((label, i) => ({ label, v: i + start }));
const five = (labels: string[]) => scale(labels, 1);
const mean = (a: Values, ids: string[]) => Math.round((sum(a, ids) / ids.length) * 10) / 10;

export const QUESTIONNAIRES: Questionnaire[] = [
  {
    code: "qs-sport", title: "QS-SPORT adulte", short: "QS-SPORT", minutes: 3, self: true,
    purpose: "Repère les situations qui demandent un avis médical avant de reprendre une activité physique.",
    source: "Cerfa 15699*01, arrêté du 20 avril 2017 (annexe II-22 du code du sport), reproduit dans le guide HAS 2018",
    licence: "texte réglementaire, libre",
    intro: "Répondez aux questions suivantes par oui ou par non. Les réponses formulées relèvent de la seule responsabilité de la personne.",
    scoring: "Aucun score. Toutes les réponses à « non » : pas d'avis médical requis par ce questionnaire. Un « oui » ou plus : consulter un médecin et lui présenter le questionnaire rempli.",
    sections: [
      { title: "Durant les douze derniers mois", items: [
        "Un membre de votre famille est-il décédé subitement d'une cause cardiaque ou inexpliquée ?",
        "Avez-vous ressenti une douleur dans la poitrine, des palpitations, un essoufflement inhabituel ou un malaise ?",
        "Avez-vous eu un épisode de respiration sifflante (asthme) ?",
        "Avez-vous eu une perte de connaissance ?",
        "Si vous avez arrêté le sport pendant 30 jours ou plus pour des raisons de santé, avez-vous repris sans l'accord d'un médecin ?",
        "Avez-vous débuté un traitement médical de longue durée (hors contraception et désensibilisation aux allergies) ?",
      ].map((text, i) => ({ id: `q${i + 1}`, text, kind: "choice" as const, options: yn() })) },
      { title: "À ce jour", items: [
        "Ressentez-vous une douleur, un manque de force ou une raideur suite à un problème osseux, articulaire ou musculaire (fracture, entorse, luxation, déchirure, tendinite, etc.) survenu durant les 12 derniers mois ?",
        "Votre pratique sportive est-elle interrompue pour des raisons de santé ?",
        "Pensez-vous avoir besoin d'un avis médical pour poursuivre votre pratique sportive ?",
      ].map((text, i) => ({ id: `q${i + 7}`, text, kind: "choice" as const, options: yn() })) },
    ],
    score: (a) => { const n = sum(a, Array.from({ length: 9 }, (_, i) => `q${i + 1}`)); return n ? { total: n, level: `réponse${n > 1 ? "s" : ""} « oui » : avis médical à demander`, alert: true } : { total: 0, level: "aucun « oui »" }; },
  },
  {
    code: "ricci", title: "Auto-évaluation de l'activité physique (Ricci et Gagnon)", short: "Ricci-Gagnon", minutes: 4, self: true,
    purpose: "Situe le niveau d'activité physique et de sédentarité : profil inactif, actif ou très actif.",
    source: "D'après J. Ricci et L. Gagnon, université de Montréal, modifié par F. Laureyns et J.-M. Séné (versions CPAM et ICM Unicancer)",
    licence: "diffusion libre, à citer",
    scoring: "Chaque réponse vaut de 1 à 5 points (de la première à la dernière proposition ; question 2 : non = 1, oui = 5, cotation à confirmer sur la fiche CPAM). Total de 9 à 45.\nMoins de 18 : inactif (sédentaire). De 18 à 35 : actif. Plus de 35 : très actif.\nCes seuils n'ont pas fait l'objet d'une validation publiée : ils servent de repère d'évolution.",
    sections: [
      { title: "Comportements sédentaires", items: [
        { id: "a1", kind: "choice", text: "Combien de temps passez-vous en position assise par jour (loisirs, télé, ordinateur, travail, etc.) ?", options: five(["Plus de 5 h", "4 à 5 h", "3 à 4 h", "2 à 3 h", "Moins de 2 h"]) },
      ] },
      { title: "Activités physiques de loisir (dont sport)", items: [
        { id: "b1", kind: "choice", text: "Pratiquez-vous régulièrement une ou des activités physiques ?", options: [{ label: "Non", v: 1 }, { label: "Oui", v: 5 }] },
        { id: "b2", kind: "choice", text: "À quelle fréquence pratiquez-vous l'ensemble de ces activités ?", options: five(["1 à 2 fois par mois", "1 fois par semaine", "2 fois par semaine", "3 fois par semaine", "4 fois par semaine ou plus"]) },
        { id: "b3", kind: "choice", text: "Combien de minutes consacrez-vous en moyenne à chaque séance d'activité physique ?", options: five(["Moins de 15 min", "16 à 30 min", "31 à 45 min", "46 à 60 min", "Plus de 60 min"]) },
        { id: "b4", kind: "choice", text: "Habituellement, comment percevez-vous votre effort ? 1 représente un effort très facile et 5 un effort difficile.", options: five(["1", "2", "3", "4", "5"]) },
      ] },
      { title: "Activités physiques quotidiennes", items: [
        { id: "c1", kind: "choice", text: "Quelle intensité d'activité physique votre travail requiert-il ?", options: five(["Légère", "Modérée", "Moyenne", "Intense", "Très intense"]) },
        { id: "c2", kind: "choice", text: "En dehors de votre travail régulier, combien d'heures consacrez-vous par semaine aux travaux légers : ménage, bricolage, jardinage, etc. ?", options: five(["Moins de 2 h", "3 à 4 h", "5 à 6 h", "7 à 9 h", "Plus de 10 h"]) },
        { id: "c3", kind: "choice", text: "Combien de minutes par jour consacrez-vous à la marche ?", options: five(["Moins de 15 min", "15 à 30 min", "31 à 45 min", "46 à 60 min", "Plus de 60 min"]) },
        { id: "c4", kind: "choice", text: "Combien d'étages, en moyenne, montez-vous à pied chaque jour ?", options: five(["Moins de 2", "3 à 5", "6 à 10", "11 à 15", "Plus de 16"]) },
      ] },
    ],
    score: (a) => {
      const A = sum(a, ["a1"]), B = sum(a, ["b1", "b2", "b3", "b4"]), C = sum(a, ["c1", "c2", "c3", "c4"]), t = A + B + C;
      return { total: t, unit: "/ 45", level: t < 18 ? "inactif" : t <= 35 ? "actif" : "très actif", detail: `sédentarité ${A}/5, loisirs ${B}/20, quotidien ${C}/20`, alert: t < 18 };
    },
  },
  {
    code: "marshall", title: "Questionnaire de Marshall", short: "Marshall", minutes: 1, self: true,
    purpose: "Deux questions pour savoir si la personne est suffisamment active.",
    source: "Marshall A.L. et al., Br J Sports Med 2005 ; version française de l'auto-questionnaire HAS « douleur chronique » (2024)",
    licence: "libre, à citer",
    intro: "Choisissez une seule réponse et répondez aux deux questions.",
    scoring: "Score de 0 à 8. 4 ou plus : suffisamment actif. De 0 à 3 : insuffisamment actif.",
    sections: [{ items: [
      { id: "m1", kind: "choice", text: "Combien de fois par semaine faites-vous 20 minutes d'activité physique intense au point de transpirer ou de haleter ? Par exemple : jogging, port de charge lourde, aérobic ou cyclisme à allure rapide.", options: [{ label: "Plus de 3 fois par semaine", v: 4 }, { label: "1 à 2 fois par semaine", v: 2 }, { label: "Jamais", v: 0 }] },
      { id: "m2", kind: "choice", text: "Combien de fois par semaine faites-vous 30 minutes d'activité physique modérée, ou de la marche, qui augmente votre fréquence cardiaque ou qui vous fait respirer plus fort que normalement ? Par exemple : tondre la pelouse, porter des charges légères, faire du vélo à allure modérée ou jouer au tennis en double.", options: [{ label: "Plus de 5 fois par semaine", v: 4 }, { label: "3 à 4 fois par semaine", v: 2 }, { label: "1 à 2 fois par semaine", v: 1 }, { label: "Jamais", v: 0 }] },
    ] }],
    score: (a) => { const t = sum(a, ["m1", "m2"]); return { total: t, unit: "/ 8", level: t >= 4 ? "suffisamment actif" : "insuffisamment actif", alert: t < 4 }; },
  },
  {
    code: "ipaq", title: "IPAQ, version courte", short: "IPAQ", minutes: 5, self: true,
    purpose: "Mesure l'activité physique des 7 derniers jours en MET-minutes par semaine et le temps passé assis.",
    source: "International Physical Activity Questionnaire, version courte auto-administrée (Craig et al. 2003) ; calcul selon l'ONAPS et les recommandations IPAQ 2005. Formulation française de l'association, la traduction officielle étant disponible sur le site IPAQ",
    licence: "licence Creative Commons CC BY 4.0",
    intro: "Pensez aux 7 derniers jours, et seulement aux activités faites au moins 10 minutes d'affilée. Indiquez 0 si vous n'en avez pas fait.",
    scoring: "MET-min/semaine = 3,3 × minutes × jours de marche + 4 × minutes × jours d'activité modérée + 8 × minutes × jours d'activité intense (durées plafonnées à 180 min par jour).\nNiveau élevé : activité intense 3 jours ou plus et 1 500 MET-min ou plus, ou 7 jours d'activités cumulées et 3 000 MET-min ou plus.\nNiveau modéré : activité intense 3 jours ou plus à 20 min par jour, ou 5 jours ou plus d'activité modérée ou de marche à 30 min par jour, ou 5 jours ou plus d'activités cumulées et 600 MET-min ou plus.\nNiveau faible : aucun de ces critères.",
    sections: [
      { title: "Activités intenses", help: "Efforts qui demandent beaucoup et font respirer beaucoup plus fort : porter des charges lourdes, bêcher, aérobic, vélo rapide.", items: [
        { id: "vd", kind: "number", text: "Combien de jours avez-vous fait des activités intenses ?", unit: "jours", min: 0, max: 7 },
        { id: "vm", kind: "number", text: "Ces jours-là, combien de temps y avez-vous consacré, en général, par jour ?", unit: "minutes par jour", min: 0, max: 960, optional: true },
      ] },
      { title: "Activités modérées", help: "Efforts modérés qui font respirer un peu plus fort : porter des charges légères, vélo à allure tranquille, tennis en double. Sans compter la marche.", items: [
        { id: "md", kind: "number", text: "Combien de jours avez-vous fait des activités modérées ?", unit: "jours", min: 0, max: 7 },
        { id: "mm", kind: "number", text: "Ces jours-là, combien de temps y avez-vous consacré, en général, par jour ?", unit: "minutes par jour", min: 0, max: 960, optional: true },
      ] },
      { title: "Marche", help: "Au travail, à la maison, pour vous déplacer ou pour le loisir.", items: [
        { id: "wd", kind: "number", text: "Combien de jours avez-vous marché au moins 10 minutes d'affilée ?", unit: "jours", min: 0, max: 7 },
        { id: "wm", kind: "number", text: "Ces jours-là, combien de temps avez-vous marché, en général, par jour ?", unit: "minutes par jour", min: 0, max: 960, optional: true },
      ] },
      { title: "Temps assis", items: [
        { id: "sit", kind: "number", text: "Un jour de semaine, combien de temps passez-vous assis, en général (travail, maison, transport, écrans) ?", unit: "heures par jour", min: 0, max: 24, optional: true },
      ] },
    ],
    score: (a) => {
      const d = (k: string) => Math.min(7, a[k] ?? 0), m = (k: string, dk: string) => (d(dk) ? Math.min(180, a[k] ?? 0) : 0);
      const V = 8 * m("vm", "vd") * d("vd"), M = 4 * m("mm", "md") * d("md"), W = 3.3 * m("wm", "wd") * d("wd"), t = Math.round(V + M + W);
      const days = d("vd") + d("md") + d("wd");
      const high = (d("vd") >= 3 && V >= 1500) || (days >= 7 && t >= 3000);
      const mod = (d("vd") >= 3 && m("vm", "vd") >= 20) || (d("md") + d("wd") >= 5 && (m("mm", "md") >= 30 || m("wm", "wd") >= 30)) || (days >= 5 && t >= 600);
      return { total: t, unit: "MET-min/sem", level: high ? "niveau élevé" : mod ? "niveau modéré" : "niveau faible", detail: a.sit != null ? `assis ${a.sit} h par jour` : undefined, alert: !high && !mod };
    },
  },
  {
    code: "sarcf", title: "SARC-F, perte musculaire", short: "SARC-F", minutes: 2, self: true,
    purpose: "Dépistage rapide de la sarcopénie (perte de force et de masse musculaire), surtout après 65 ans.",
    source: "Malmstrom T.K., Morley J.E., JAMDA 2013 ; seuil EWGSOP2 (2019). Formulation française de l'association",
    licence: "libre, à citer",
    scoring: "Questions 1 à 4 : aucune difficulté 0, un peu 1, beaucoup ou incapable 2. Chutes : aucune 0, 1 à 3 chutes 1, 4 ou plus 2. Total de 0 à 10 : 4 ou plus évoque une sarcopénie probable, à confirmer par la force de préhension ou le lever de chaise.",
    sections: [{ items: [
      { id: "s1", kind: "choice", text: "Quelle difficulté avez-vous pour soulever et porter une charge de 4,5 kg ?", options: scale(["Aucune", "Un peu", "Beaucoup, ou incapable"]) },
      { id: "s2", kind: "choice", text: "Quelle difficulté avez-vous pour traverser une pièce à pied ?", options: scale(["Aucune", "Un peu", "Beaucoup, avec une aide, ou incapable"]) },
      { id: "s3", kind: "choice", text: "Quelle difficulté avez-vous pour vous lever d'une chaise ou d'un lit sans vous aider de vos mains ?", options: scale(["Aucune", "Un peu", "Beaucoup, ou incapable sans aide"]) },
      { id: "s4", kind: "choice", text: "Quelle difficulté avez-vous pour monter 10 marches d'escalier ?", options: scale(["Aucune", "Un peu", "Beaucoup, ou incapable"]) },
      { id: "s5", kind: "choice", text: "Combien de fois êtes-vous tombé(e) au cours des 12 derniers mois ?", options: [{ label: "Aucune", v: 0 }, { label: "1 à 3 fois", v: 1 }, { label: "4 fois ou plus", v: 2 }] },
    ] }],
    score: (a) => { const t = sum(a, ["s1", "s2", "s3", "s4", "s5"]); return { total: t, unit: "/ 10", level: t >= 4 ? "sarcopénie probable, à confirmer par un test de force" : "pas d'argument pour une sarcopénie", alert: t >= 4 }; },
  },
  {
    code: "tsk", title: "Échelle de Tampa, peur du mouvement", short: "Tampa", minutes: 5, self: true,
    purpose: "Mesure la kinésiophobie : la peur de se blesser ou d'avoir mal en bougeant, frein fréquent chez les personnes douloureuses.",
    source: "Tampa Scale for Kinesiophobia (Kori et al. 1990), version française de Grisart et Masquelier (UCLouvain) ; seuil de Vlaeyen et al. 1995. Texte relevé sur monbilansportsante.fr, à confronter à la publication",
    licence: "usage clinique libre, à citer",
    intro: "Pour chaque affirmation, indiquez ce qui correspond le mieux à ce que vous pensez.",
    scoring: "De 1 (faux) à 4 (vrai) ; les affirmations 4, 8, 12 et 16 sont comptées à l'envers. Total de 17 à 68 : plus de 37 indique une peur du mouvement élevée, à travailler par une reprise très progressive et expliquée.",
    sections: [{ items: [
      "J'ai peur de me blesser si je fais de l'activité physique.", "Ma douleur ne ferait qu'augmenter si j'essayais de la vaincre.", "Mon corps me dit que quelque chose ne va vraiment pas.",
      "Si je faisais de l'activité physique, ma douleur serait probablement soulagée.", "Les gens ne prennent pas mon état de santé assez au sérieux.", "Mon accident ou ma maladie a mis mon corps en danger pour le reste de mes jours.",
      "La douleur signifie toujours que je suis blessé(e).", "Même si quelque chose aggrave ma douleur, cela ne veut pas dire que c'est dangereux.", "J'ai peur de me blesser accidentellement.",
      "La meilleure façon d'empêcher que ma douleur s'aggrave est de m'assurer de ne pas faire de mouvements inutiles.", "Je n'aurais pas tant de douleurs s'il ne se passait pas quelque chose de grave dans mon corps.", "Bien que ma condition soit pénible, je serais mieux si j'étais physiquement actif(ve).",
      "La douleur m'indique quand arrêter de faire des activités physiques pour que je ne me blesse pas.", "Il n'est pas prudent qu'une personne avec un état de santé comme le mien soit physiquement active.", "Je ne peux pas faire tout ce qu'une personne en bonne santé peut faire parce que j'ai plus de risques de me blesser.",
      "Bien qu'il y ait quelque chose qui me cause beaucoup de douleurs, je ne pense pas que ce soit vraiment grave.", "Personne ne devrait être obligé de faire des exercices lorsqu'il ressent de la douleur.",
    ].map((text, i) => ({ id: `t${i + 1}`, text, kind: "choice" as const, options: [4, 8, 12, 16].includes(i + 1) ? [{ label: "Faux", v: 4 }, { label: "Douteux", v: 3 }, { label: "Possible", v: 2 }, { label: "Vrai", v: 1 }] : five(["Faux", "Douteux", "Possible", "Vrai"]) })) }],
    score: (a) => { const t = sum(a, Array.from({ length: 17 }, (_, i) => `t${i + 1}`)); return { total: t, unit: "/ 68", level: t > 37 ? "peur du mouvement élevée" : "peur du mouvement faible à modérée", alert: t > 37 }; },
  },
  {
    code: "emaps", title: "EMAPS, motivation à l'activité physique", short: "EMAPS", minutes: 6, self: true,
    purpose: "Décrit pourquoi la personne bouge (plaisir, valeurs, culpabilité, pression des autres, absence de motivation) pour adapter l'accompagnement.",
    source: "Échelle de motivation envers l'activité physique en contexte de santé, Boiché, Gourlan, Trouilloud et Sarrazin, J Health Psychol 2019. Texte relevé sur monbilansportsante.fr",
    licence: "échelle de recherche, libre à citer",
    intro: "Pourquoi pratiqueriez-vous une activité physique ? Indiquez dans quelle mesure chaque affirmation correspond aux raisons pour lesquelles vous pratiquez, ou pratiqueriez, une activité physique.",
    scoring: "Réponses de 1 (pas du tout) à 7 (très fortement). Moyenne de trois affirmations par forme de motivation : intrinsèque (1, 6, 11), intégrée (7, 10, 13), identifiée (4, 12, 16), introjectée (3, 14, 18), externe (9, 15, 17), amotivation (2, 5, 8). Répartition déduite du contenu, à confirmer avec l'article. Pas de seuil : on lit le profil et son évolution.",
    sections: [{ items: [
      "Pour le plaisir que je ressens lorsque je pratique des activités physiques.", "Je n'en ai aucune idée, je crois que ça ne me sert à rien.", "Parce que je me sentirais mal si je ne faisais pas cet effort.",
      "Parce que je pense que l'activité physique est une bonne chose pour mon développement personnel.", "Je ne sais pas vraiment ; j'ai l'impression de perdre mon temps lorsque je fais de l'activité physique.", "Pour la satisfaction que je ressens à progresser dans ce genre d'activités.",
      "Parce que l'activité physique fait partie intégrante du style de vie que j'ai choisi.", "Franchement, je fais de l'activité physique mais je ne vois pas l'intérêt.", "Pour ne pas avoir à entendre les reproches de certaines personnes.",
      "Parce que je considère que faire de l'activité physique est une partie de mon identité.", "Pour les sensations agréables que me procure l'activité physique.", "Parce que personnellement je considère que c'est un facteur de bien-être.",
      "Parce que faire de l'activité physique est cohérent avec mes valeurs.", "Parce que je me sentirais nerveux(se) si je n'en faisais pas.", "Parce que certaines personnes me mettent la pression pour que je le fasse.",
      "Parce que je pense que l'activité physique me permettra de me sentir mieux.", "Parce que j'y suis obligé(e) par mon entourage.", "Parce que je dois le faire pour me sentir bien avec moi-même.",
    ].map((text, i) => ({ id: `e${i + 1}`, text, kind: "choice" as const, options: five(["Pas du tout", "Très peu", "Peu", "Moyennement", "Assez", "Fortement", "Très fortement"]) })) }],
    score: (a) => {
      const k = (n: number[]) => mean(a, n.map((i) => `e${i}`));
      const r = { intrinsèque: k([1, 6, 11]), intégrée: k([7, 10, 13]), identifiée: k([4, 12, 16]), introjectée: k([3, 14, 18]), externe: k([9, 15, 17]), amotivation: k([2, 5, 8]) };
      const auto = Math.round(((r.intrinsèque + r.intégrée + r.identifiée) / 3) * 10) / 10, ctrl = Math.round(((r.introjectée + r.externe) / 2) * 10) / 10;
      return { total: null, level: auto >= ctrl ? "motivation surtout autonome" : "motivation surtout contrôlée", detail: Object.entries(r).map(([n, v]) => `${n} ${v}`).join(", "), alert: r.amotivation >= 4 };
    },
  },
  {
    code: "scoff", title: "SCOFF-F, troubles du comportement alimentaire", short: "SCOFF-F", minutes: 1, self: true,
    purpose: "Cinq questions de dépistage des troubles du comportement alimentaire.",
    source: "SCOFF (Morgan et al. 1999), version française SCOFF-F de Garcia et al., Clin Nutr 2011. Texte relevé sur monbilansportsante.fr",
    licence: "libre, à citer",
    scoring: "Un point par « oui ». 2 points ou plus : suspicion de trouble du comportement alimentaire, à signaler au médecin traitant.",
    sections: [{ items: [
      "Vous êtes-vous déjà fait vomir parce que vous ne vous sentiez pas bien, « l'estomac plein » ?", "Craignez-vous d'avoir perdu le contrôle des quantités que vous mangez ?",
      "Avez-vous récemment perdu plus de six kilogrammes en moins de trois mois ?", "Pensez-vous que vous êtes trop gros(se) alors que les autres vous trouvent trop mince ?",
      "Diriez-vous que la nourriture est quelque chose qui occupe une place dominante dans votre vie ?",
    ].map((text, i) => ({ id: `f${i + 1}`, text, kind: "choice" as const, options: yn() })) }],
    score: (a) => { const t = sum(a, ["f1", "f2", "f3", "f4", "f5"]); return { total: t, unit: "/ 5", level: t >= 2 ? "dépistage positif, avis médical" : "dépistage négatif", alert: t >= 2 }; },
  },
  {
    code: "douleur", title: "Douleur, échelle numérique", short: "Douleur", minutes: 1, self: true,
    purpose: "Intensité de la douleur actuelle, la plus forte et habituelle de la semaine.",
    source: "Échelle numérique de 0 à 10, formulation de l'auto-questionnaire HAS « douleur chronique » (2024)",
    licence: "libre",
    numbered: true,
    scoring: "De 0 (pas de douleur) à 10 (douleur maximale imaginable). Repères usuels : 1 à 3 légère, 4 à 6 modérée, 7 ou plus intense. Une douleur à 7 ou plus le jour de la séance fait adapter ou reporter l'exercice.",
    sections: [{ help: "0 : pas de douleur. 10 : douleur maximale imaginable.", items: [
      { id: "now", kind: "choice", text: "Cochez le chiffre qui décrit le mieux votre douleur en ce moment.", options: scale(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) },
      { id: "max", kind: "choice", text: "Et votre douleur la plus intense au cours de la dernière semaine ?", options: scale(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) },
      { id: "avg", kind: "choice", text: "Et votre douleur en général au cours de la dernière semaine ?", options: scale(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) },
    ] }],
    score: (a) => { const t = a.avg ?? a.now ?? 0; return { total: t, unit: "/ 10", level: t >= 7 ? "douleur intense" : t >= 4 ? "douleur modérée" : t >= 1 ? "douleur légère" : "pas de douleur", detail: `maintenant ${a.now}, au pire ${a.max}`, alert: (a.now ?? 0) >= 7 }; },
  },
];

export const RESTRICTED: Restricted[] = [
  { code: "sf", title: "SF-12 et SF-36", purpose: "Qualité de vie.", why: "Propriété de QualityMetric (Optum), licence payante.", where: "Alternative libre pour un usage non commercial : le RAND-36 (mêmes questions que le SF-36 version 1), rand.org." },
  { code: "mna", title: "MNA et MNA-SF", purpose: "Dénutrition de la personne âgée.", why: "Propriété de Nestlé : reproduction dans un logiciel sur autorisation.", where: "Version papier sur mna-elderly.com ; sinon les critères HAS 2021 de dénutrition." },
  { code: "stopbang", title: "STOP-Bang", purpose: "Risque d'apnée du sommeil.", why: "Droits réservés, University Health Network (Toronto).", where: "Autorisation à demander sur stopbang.ca." },
  { code: "epworth", title: "Échelle de somnolence d'Epworth", purpose: "Somnolence dans la journée.", why: "Droits de M. Johns, licence via Mapi Research Trust pour un usage logiciel.", where: "eprovide.mapi-trust.org." },
  { code: "duke", title: "Profil de santé de Duke", purpose: "Santé physique, mentale et sociale.", why: "Droits de l'université Duke, conditions d'usage non publiées.", where: "Version papier à utiliser hors logiciel, ou autorisation à demander à Duke." },
  { code: "urica", title: "URICA, aptitude au changement (32 items)", purpose: "Stade de changement.", why: "Texte français complet non vérifié.", where: "Le stade de changement en une question (modèle transthéorique, recommandé par la HAS) est déjà dans le bilan." },
  { code: "borg", title: "Échelles de Borg (6-20 et CR-10)", purpose: "Effort perçu.", why: "Les planches officielles sont sous licence (Borg Perception).", where: "Le pointage enregistre seulement le chiffre donné par la personne ; montrer la planche papier de l'association." },
];

export const byCode = (code: string) => QUESTIONNAIRES.find((q) => q.code === code);

/** Lit les réponses d'un formulaire : l'index de l'option cochée devient sa valeur. */
export function readValues(q: Questionnaire, f: FormData): { values: Values; missing: number } {
  const values: Values = {};
  let missing = 0;
  for (const it of items(q)) {
    const raw = f.get(it.id);
    if (raw == null || String(raw).trim() === "") { values[it.id] = null; if (!it.optional) missing++; continue; }
    if (it.kind === "number") { const n = Number(String(raw).replace(",", ".")); values[it.id] = Number.isFinite(n) ? n : null; }
    else values[it.id] = it.options[Number(raw)]?.v ?? null;
  }
  return { values, missing };
}

