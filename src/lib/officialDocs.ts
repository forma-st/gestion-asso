import { db } from "./db";
import { currentSeason, getAsso, type Asso } from "./association";
import { ageAt, date, longDate } from "./format";
import { balances, incomeStatement } from "./accounting";
import { CATEGORIES } from "./ledger";
import { seasonStats } from "./stats";
import { buildPdf, eurPdf, type Block } from "./pdf";

/**
 * Documents officiels générés à partir des données de l'application (AG, préfecture, bureau, finances, conventions).
 * Chaque document est un PDF pré-rempli ; les blancs (____) restent à compléter à la main quand l'information n'existe pas.
 */
export type Param = { k: string; label: string; type?: "date" | "time" | "text" | "textarea" | "facility" | "client" | "number"; def?: string };
export type DocDef = { id: string; group: string; title: string; hint: string; category: string; params: Param[]; build: (p: Record<string, string>) => Promise<{ title: string; blocks: Block[] }> };

const blank = (v?: string, n = 24) => (v && v.trim() ? v.trim() : "_".repeat(n));
const dayFr = (v?: string) => (v ? longDate(new Date(`${v}T12:00:00`)) : "____ / ____ / ________");
const ODJ_AG = "Rapport moral du président\nRapport d'activité de la saison\nRapport financier et approbation des comptes\nQuitus au bureau\nMontant des cotisations de la saison prochaine\nÉlection / renouvellement des membres du bureau\nQuestions diverses";
const numbered = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => `${i + 1}. ${l}`).join("\n");
const AG_PARAMS: Param[] = [{ k: "date", label: "Date de l'AG", type: "date" }, { k: "heure", label: "Heure", type: "time", def: "19:00" }, { k: "lieu", label: "Lieu", def: "Salle polyvalente" }];

async function voters() {
  const season = await currentSeason();
  const list = season ? await db.member.findMany({ where: { archived: false, memberships: { some: { seasonId: season.id, status: "VALIDEE" } } }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }) : [];
  return { season, adults: list.filter((m) => (ageAt(m.birthDate) ?? 18) >= 16) };
}
async function officers() {
  return db.user.findMany({ where: { active: true, boardRole: { not: null } }, orderBy: { createdAt: "asc" }, select: { name: true, boardRole: true, email: true, phone: true } });
}
const seat = (a: Asso) => [a.address, [a.postalCode, a.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "____________________";
const sign = (a: Asso): Block => ({ t: "sign", label: `Le président, ${a.president || "____________"}` });

export const DOCS: DocDef[] = [
  // ------------------------------------------------------------ assemblée générale
  { id: "ag-convocation", group: "Assemblée générale", title: "Convocation et pouvoir", hint: "À envoyer au moins 15 jours avant (ou le délai des statuts).", category: "AG", params: [...AG_PARAMS, { k: "odj", label: "Ordre du jour (une ligne par point)", type: "textarea", def: ODJ_AG }],
    async build(p) { const a = await getAsso(); return { title: `Convocation à l'AG du ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Convocation à l'assemblée générale ordinaire" },
      { t: "p", text: `Madame, Monsieur, cher(e) adhérent(e),\n\nNous avons le plaisir de vous convier à l'assemblée générale ordinaire de ${a.name}, le ${dayFr(p.date)} à ${blank(p.heure, 6)}, ${blank(p.lieu)}.` },
      { t: "p", text: `Ordre du jour :\n${numbered(p.odj || ODJ_AG)}` },
      { t: "p", text: "Seuls les membres à jour de leur cotisation peuvent voter. Si vous ne pouvez pas venir, donnez pouvoir à un autre membre avec le coupon ci-dessous. Les candidatures au bureau sont à adresser au président avant l'assemblée.", size: 9 },
      sign(a), { t: "space", h: 30 },
      { t: "p", text: `POUVOIR\nJe soussigné(e) ______________________________ donne pouvoir à ______________________________ pour me représenter et voter en mon nom à l'assemblée générale de ${a.name} du ${dayFr(p.date)}.\nFait à ______________, le ______________\nSignature, précédée de « bon pour pouvoir » :`, size: 9.5 },
    ] }; } },
  { id: "ag-emargement", group: "Assemblée générale", title: "Feuille d'émargement", hint: "Liste des membres votants à jour de cotisation.", category: "AG", params: AG_PARAMS.slice(0, 1),
    async build(p) { const a = await getAsso(); const { season, adults } = await voters(); return { title: `Émargement AG ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Feuille d'émargement - assemblée générale" },
      { t: "p", text: `${a.name} · assemblée générale du ${dayFr(p.date)} · ${adults.length} membre(s) votant(s) à jour de cotisation (saison ${season?.label ?? ""}). Quorum prévu par les statuts : ________`, size: 9 },
      { t: "table", head: ["Nom", "Prénom", "Pouvoir donné à", "Signature"], widths: [140, 110, 125, 120], rows: adults.map((m) => [m.lastName, m.firstName, "", ""]) },
    ] }; } },
  { id: "ag-activite", group: "Assemblée générale", title: "Rapport d'activité", hint: "Rempli avec les chiffres de la saison : adhérents, cours, présences, événements, bénévolat.", category: "AG", params: [],
    async build() { const a = await getAsso(); const season = await currentSeason(); if (!season) return { title: "Rapport d'activité", blocks: [{ t: "p", text: "Aucune saison." }] };
      const st = await seasonStats(season.id);
      return { title: `Rapport d'activité ${season.label}`, blocks: [
        { t: "title", text: `Rapport d'activité - saison ${season.label}` },
        { t: "p", text: `${a.name} a accueilli ${st.total} adhérent(s) cette saison, dont ${st.newcomers} nouveau(x) et ${st.renewed} réinscrit(s)${st.retention != null ? ` (fidélité ${Math.round(st.retention * 100)} %)` : ""}, et ${st.minors} mineur(s).` },
        { t: "table", head: ["Cours", "Inscrits", "Séances tenues", "Présents en moyenne"], widths: [215, 80, 100, 100], right: [1, 2, 3], rows: st.attendance.map((g) => [g.name, `${g.enrolled}${g.capacity ? ` / ${g.capacity}` : ""}`, String(g.held), g.avg.toFixed(1).replace(".", ",")]) },
        { t: "table", head: ["Tranche d'âge", "Adhérents"], widths: [395, 100], right: [1], rows: st.ages.filter((x) => x.n).map((x) => [x.label, String(x.n)]) },
        { t: "table", head: ["Commune", "Adhérents"], widths: [395, 100], right: [1], rows: st.cities.slice(0, 10).map(([c, n]) => [c, String(n)]) },
        ...(st.events.length ? [{ t: "table" as const, head: ["Événement", "Participants", "Bénévoles"], widths: [295, 100, 100], right: [1, 2], rows: st.events.map((e) => [e.title, String(e.participants), String(e.volunteers)]) }] : []),
        { t: "p", text: `Bénévolat : ${st.volunteerHours.toLocaleString("fr-FR")} heure(s) données à l'association.` },
        { t: "p", text: "Faits marquants de la saison :\n______________________________________________________________________\n______________________________________________________________________\n______________________________________________________________________" },
      ] }; } },
  { id: "ag-financier", group: "Assemblée générale", title: "Rapport financier", hint: "Compte de résultat de la saison, soldes et budget de la saison suivante.", category: "RAPPORT", params: [],
    async build() { const a = await getAsso(); const season = await currentSeason(); const st = season ? await incomeStatement(season.start, season.end) : null; const bal = await balances();
      const budget = season ? await db.budgetLine.findMany({ where: { seasonId: season.id } }) : [];
      return { title: `Rapport financier ${season?.label ?? ""}`, blocks: [
        { t: "title", text: `Rapport financier - saison ${season?.label ?? ""}` },
        { t: "p", text: `Du ${season ? date(season.start) : ""} au ${season ? date(season.end) : ""}. Comptabilité de trésorerie (recettes et dépenses encaissées).`, size: 9 },
        { t: "table", head: ["Recettes", "Montant"], widths: [395, 100], right: [1], rows: [...(st?.recettes.map((r) => [`${r.id} - ${r.label}`, eurPdf(r.amount)]) ?? []), ["Total recettes", eurPdf(st?.totalR ?? 0)]] },
        { t: "table", head: ["Dépenses", "Montant"], widths: [395, 100], right: [1], rows: [...(st?.depenses.map((r) => [`${r.id} - ${r.label}`, eurPdf(r.amount)]) ?? []), ["Total dépenses", eurPdf(st?.totalD ?? 0)]] },
        { t: "kv", rows: [["Résultat de la saison", eurPdf(st?.result ?? 0)], ["Solde banque", eurPdf(bal.BANQUE)], ["Solde caisse", eurPdf(bal.CAISSE)], ["Trésorerie totale", eurPdf(bal.BANQUE + bal.CAISSE)]] },
        ...(budget.length ? [{ t: "table" as const, head: ["Budget prévisionnel", "Montant"], widths: [395, 100], right: [1], rows: budget.map((b) => [`${b.category} - ${CATEGORIES.find((c) => c.id === b.category)?.label ?? ""}`, eurPdf(Math.abs(b.amount))]) }] : []),
        { t: "p", text: `Présenté par ${a.treasurer || "le trésorier"} à l'assemblée générale, qui est invitée à approuver les comptes et à donner quitus au bureau.`, size: 9 },
      ] }; } },
  { id: "ag-moral", group: "Assemblée générale", title: "Rapport moral (trame)", hint: "Plan à compléter par le président.", category: "AG", params: [],
    async build() { const a = await getAsso(); const season = await currentSeason(); return { title: `Rapport moral ${season?.label ?? ""}`, blocks: [
      { t: "title", text: `Rapport moral - saison ${season?.label ?? ""}` },
      { t: "p", text: `Présenté par ${a.president || "le président"} au nom du bureau de ${a.name}.` },
      ...["Le projet de l'association et ses valeurs", "Ce que la saison a apporté (adhérents, cours, événements)", "Les difficultés rencontrées", "Les remerciements (bénévoles, intervenants, partenaires, mairie)", "Les perspectives pour la saison prochaine"].flatMap((h) => [{ t: "p" as const, text: h, bold: true }, { t: "p" as const, text: "______________________________________________________________________\n______________________________________________________________________" }]),
    ] }; } },
  { id: "ag-pv", group: "Assemblée générale", title: "Procès-verbal d'AG (trame)", hint: "Pré-rempli avec la date, le lieu et le nombre de votants.", category: "AG", params: AG_PARAMS,
    async build(p) { const a = await getAsso(); const { adults } = await voters(); const off = await officers(); return { title: `PV de l'AG du ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Procès-verbal de l'assemblée générale ordinaire" },
      { t: "p", text: `Le ${dayFr(p.date)} à ${blank(p.heure, 6)}, les membres de l'association ${a.name} se sont réunis en assemblée générale ordinaire, ${blank(p.lieu)}, sur convocation du président.\n\n____ membres présents et ____ représentés sur ${adults.length} membres à jour de cotisation. Le quorum ${"est / n'est pas"} atteint.\nL'assemblée est présidée par ${a.president || "____________"}, assisté(e) de ____________________ comme secrétaire de séance.` },
      { t: "p", text: "Résolution 1 - Rapport moral : adopté à ____ voix pour, ____ contre, ____ abstentions.\nRésolution 2 - Rapport financier, approbation des comptes et quitus au bureau : adoptés à ____ voix pour, ____ contre, ____ abstentions.\nRésolution 3 - Cotisations de la saison prochaine : __________________, adoptée à ____ voix.\nRésolution 4 - Élection du bureau : voir la composition ci-dessous." },
      { t: "table", head: ["Fonction", "Nom", "Élu(e) à … voix"], widths: [150, 225, 120], rows: (off.length ? off : [{ name: "", boardRole: "Président(e)" }, { name: "", boardRole: "Trésorier(e)" }, { name: "", boardRole: "Secrétaire" }]).map((o) => [o.boardRole ?? "", o.name, ""]) },
      { t: "p", text: "Questions diverses : ______________________________________________\n\nL'ordre du jour étant épuisé, la séance est levée à ____ h ____." },
      { t: "p", text: "Le président                                                              Le secrétaire de séance" },
      { t: "p", text: "En cas de changement de dirigeants ou de statuts : déclaration dans les 3 mois (Le Compte Asso ou téléservice e-modification), avec ce PV et la liste des dirigeants.", size: 8, color: [0.4, 0.4, 0.45] },
    ] }; } },
  // ------------------------------------------------------------ préfecture
  { id: "pref-dirigeants", group: "Préfecture et Le Compte Asso", title: "Liste des dirigeants", hint: "À joindre à toute déclaration de modification.", category: "STATUTS", params: [{ k: "date", label: "Date de l'AG ou du CA qui les a élus", type: "date" }],
    async build(p) { const a = await getAsso(); const off = await officers(); return { title: `Liste des dirigeants au ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Liste des personnes chargées de l'administration" },
      { t: "kv", rows: [["Association", a.name], ["N° RNA", a.rna || "W________"], ["Siège", seat(a)], ["Élus lors de", `l'assemblée / la réunion du ${dayFr(p.date)}`]] },
      { t: "table", head: ["Fonction", "Nom et prénom", "Profession", "Nationalité"], widths: [110, 165, 120, 100], rows: off.map((o) => [o.boardRole ?? "", o.name, "", "française"]) },
      { t: "p", text: "Adresse personnelle de chacun : à compléter.\n" + off.map((o) => `${o.name} : ______________________________________________`).join("\n"), size: 9 },
      { t: "p", text: "Certifiée exacte. Fait à ______________, le ______________", size: 9.5 }, sign(a),
    ] }; } },
  { id: "pref-modification", group: "Préfecture et Le Compte Asso", title: "Déclaration de modification : marche à suivre", hint: "Changement de bureau, de siège ou de statuts : quoi déposer, où, et dans quel délai.", category: "STATUTS", params: [{ k: "date", label: "Date de la décision", type: "date" }, { k: "objet", label: "Ce qui change", def: "Renouvellement du bureau" }],
    async build(p) { const a = await getAsso(); const lim = p.date ? new Date(new Date(`${p.date}T12:00:00`).getTime() + 91 * 864e5) : null; return { title: `Déclaration de modification - ${p.objet || ""}`, blocks: [
      { t: "title", text: "Déclaration de modification" },
      { t: "kv", rows: [["Association", `${a.name} (${a.rna || "RNA à compléter"})`], ["Modification", p.objet || "____________"], ["Décidée le", dayFr(p.date)], ["À déclarer avant le", lim ? longDate(lim) : "3 mois après la décision"]] },
      { t: "p", text: "Où : en ligne sur lecompteasso.associations.gouv.fr (rubrique « Modifier mon association ») ou par le téléservice e-modification sur service-public.fr. Gratuit, sauf publication au JO pour un changement de titre, d'objet ou de siège." },
      { t: "p", text: "Pièces à fournir :\n- le procès-verbal de l'assemblée ou du CA qui a pris la décision (signé) ;\n- la liste des dirigeants à jour (changement de bureau) ;\n- les statuts modifiés, datés et signés (changement de statuts) ;\n- pour un changement de siège : la nouvelle adresse." },
      { t: "p", text: "Pensez aussi à prévenir la banque (signataires), l'assureur, la fédération et la mairie (conventions de salles).", size: 9 },
    ] }; } },
  // ------------------------------------------------------------ bureau
  { id: "ca-convocation", group: "Bureau et conseil", title: "Convocation à une réunion de bureau", hint: "Réunion du bureau ou du conseil d'administration.", category: "CA", params: [{ k: "date", label: "Date", type: "date" }, { k: "heure", label: "Heure", type: "time", def: "20:00" }, { k: "lieu", label: "Lieu", def: "Chez la présidente" }, { k: "odj", label: "Ordre du jour", type: "textarea", def: "Point sur les adhésions et les finances\nPréparation des événements\nQuestions diverses" }],
    async build(p) { const a = await getAsso(); const off = await officers(); return { title: `Convocation au bureau du ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Convocation - réunion du bureau" },
      { t: "p", text: `Les membres du bureau de ${a.name} (${off.map((o) => o.name).join(", ") || "____"}) sont convoqués le ${dayFr(p.date)} à ${blank(p.heure, 6)}, ${blank(p.lieu)}.` },
      { t: "p", text: `Ordre du jour :\n${numbered(p.odj || "")}` }, sign(a),
    ] }; } },
  { id: "ca-pv", group: "Bureau et conseil", title: "Compte rendu de réunion de bureau", hint: "Trame à remplir pendant la réunion.", category: "CA", params: [{ k: "date", label: "Date", type: "date" }],
    async build(p) { const a = await getAsso(); const off = await officers(); return { title: `Compte rendu du bureau du ${dayFr(p.date)}`, blocks: [
      { t: "title", text: "Compte rendu de réunion du bureau" },
      { t: "kv", rows: [["Association", a.name], ["Date", dayFr(p.date)], ["Présents", off.map((o) => `${o.name} (${o.boardRole})`).join(", ") || "____"], ["Excusés", "____________"]] },
      ...[1, 2, 3].flatMap((i) => [{ t: "p" as const, text: `Point ${i} : ____________________________`, bold: true }, { t: "p" as const, text: "Décision : ________________________________________________\nQui fait quoi, pour quand : ________________________________" }]),
    ] }; } },
  // ------------------------------------------------------------ finances
  { id: "fin-budget", group: "Finances et subventions", title: "Budget prévisionnel", hint: "Repris de Comptabilité › Budget ; utile pour les dossiers de subvention (Cerfa 12156).", category: "SUBVENTION", params: [],
    async build() { const a = await getAsso(); const season = await currentSeason(); const lines = season ? await db.budgetLine.findMany({ where: { seasonId: season.id } }) : [];
      const row = (type: "R" | "D") => lines.filter((l) => CATEGORIES.find((c) => c.id === l.category)?.type === type).map((l) => [`${l.category} - ${CATEGORIES.find((c) => c.id === l.category)?.label}`, eurPdf(Math.abs(l.amount))]);
      const tot = (type: "R" | "D") => lines.filter((l) => CATEGORIES.find((c) => c.id === l.category)?.type === type).reduce((x, l) => x + Math.abs(l.amount), 0);
      return { title: `Budget prévisionnel ${season?.label ?? ""}`, blocks: [
        { t: "title", text: `Budget prévisionnel - ${a.name} - ${season?.label ?? ""}` },
        ...(lines.length ? [] : [{ t: "p" as const, text: "Aucun budget saisi : renseignez-le dans Comptabilité › Budget prévisionnel." }]),
        { t: "table", head: ["Charges", "Montant"], widths: [395, 100], right: [1], rows: [...row("D"), ["Total charges", eurPdf(tot("D"))]] },
        { t: "table", head: ["Produits", "Montant"], widths: [395, 100], right: [1], rows: [...row("R"), ["Total produits", eurPdf(tot("R"))]] },
        { t: "p", text: "Le budget doit être présenté à l'équilibre. Contributions volontaires en nature (bénévolat, mise à disposition de salles) : à ajouter en comptes 86 / 87.", size: 9 },
      ] }; } },
  { id: "fin-subvention", group: "Finances et subventions", title: "Compte rendu financier de subvention", hint: "À rendre dans les 6 mois suivant la fin de l'exercice (trame du Cerfa 15059).", category: "SUBVENTION", params: [{ k: "financeur", label: "Financeur", def: "Commune" }, { k: "objet", label: "Action subventionnée", def: "Cours de yoga doux pour les seniors" }, { k: "montant", label: "Montant accordé (€)", type: "number", def: "300" }],
    async build(p) { const a = await getAsso(); const season = await currentSeason(); const st = season ? await incomeStatement(season.start, season.end) : null; return { title: `Compte rendu de subvention - ${p.financeur}`, blocks: [
      { t: "title", text: "Compte rendu financier de l'action subventionnée" },
      { t: "kv", rows: [["Association", `${a.name} (${a.siret ? `SIRET ${a.siret}` : a.rna})`], ["Financeur", p.financeur || "____"], ["Action", p.objet || "____"], ["Subvention accordée", eurPdf(Number(p.montant) || 0)], ["Exercice", season?.label ?? ""]] },
      { t: "p", text: "1. Bilan qualitatif de l'action (objectifs, public touché, résultats) :\n______________________________________________________________________\n______________________________________________________________________" },
      { t: "table", head: ["Charges de l'action", "Prévu", "Réalisé"], widths: [295, 100, 100], right: [1, 2], rows: [["Intervenants", "", ""], ["Location de salle", "", ""], ["Matériel", "", ""], ["Total", "", ""]] },
      { t: "table", head: ["Produits de l'action", "Prévu", "Réalisé"], widths: [295, 100, 100], right: [1, 2], rows: [[`Subvention ${p.financeur}`, eurPdf(Number(p.montant) || 0), ""], ["Participation des bénéficiaires", "", ""], ["Fonds propres", "", ""], ["Total", "", ""]] },
      { t: "p", text: `Pour mémoire, comptes de la saison : recettes ${eurPdf(st?.totalR ?? 0)}, dépenses ${eurPdf(st?.totalD ?? 0)}, résultat ${eurPdf(st?.result ?? 0)}.`, size: 9 },
      { t: "p", text: "Je certifie exactes les informations du présent compte rendu.", size: 9 }, sign(a),
    ] }; } },
  // ------------------------------------------------------------ conventions
  { id: "conv-salle", group: "Conventions", title: "Convention de mise à disposition de salle", hint: "Pré-remplie avec la salle, son propriétaire et les créneaux des cours.", category: "CONVENTION", params: [{ k: "facility", label: "Salle", type: "facility" }, { k: "debut", label: "Début", type: "date" }, { k: "fin", label: "Fin", type: "date" }, { k: "redevance", label: "Redevance annuelle (€, 0 si gratuite)", type: "number", def: "0" }],
    async build(p) { const a = await getAsso(); const f = p.facility ? await db.facility.findUnique({ where: { id: p.facility }, include: { groups: { where: { active: true } } } }) : null; const WD = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
      return { title: `Convention de mise à disposition - ${f?.name ?? ""}`, blocks: [
        { t: "title", text: "Convention de mise à disposition d'un équipement" },
        { t: "p", text: `Entre ${f?.owner || "____________________ (propriétaire)"}, ci-après « le propriétaire »,\net l'association ${a.name}, ${seat(a)}${a.rna ? `, RNA ${a.rna}` : ""}, représentée par ${a.president || "son président"}, ci-après « l'association ».` },
        { t: "p", text: "Article 1 - Objet", bold: true }, { t: "p", text: `Le propriétaire met à disposition de l'association l'équipement « ${f?.name ?? "____"} »${f?.address ? `, ${f.address}` : ""}${f?.city ? ` à ${f.city}` : ""}, pour ses activités de yoga et de bien-être.` },
        { t: "p", text: "Article 2 - Créneaux", bold: true }, { t: "p", text: f?.groups.length ? f.groups.map((g) => `- le ${WD[g.weekday]} de ${g.startTime} à ${g.endTime} (${g.name})`).join("\n") + "\nhors vacances scolaires, sauf accord." : "____________________" },
        { t: "p", text: "Article 3 - Durée", bold: true }, { t: "p", text: `Du ${dayFr(p.debut)} au ${dayFr(p.fin)}, renouvelable par accord écrit.` },
        { t: "p", text: "Article 4 - Conditions financières", bold: true }, { t: "p", text: Number(p.redevance) > 0 ? `Redevance annuelle de ${eurPdf(Number(p.redevance))}, payable sur facture.` : "Mise à disposition à titre gratuit. Cet avantage en nature pourra être valorisé dans les comptes de l'association." },
        { t: "p", text: "Article 5 - Obligations de l'association", bold: true }, { t: "p", text: "L'association utilise les locaux conformément à leur destination, les rend propres et rangés, respecte les consignes de sécurité, signale tout dommage et assure la surveillance de ses adhérents pendant les créneaux." },
        { t: "p", text: "Article 6 - Assurance", bold: true }, { t: "p", text: "L'association déclare être assurée en responsabilité civile pour ses activités et fournit chaque année l'attestation de son assureur." },
        { t: "p", text: "Article 7 - Résiliation", bold: true }, { t: "p", text: "Chaque partie peut résilier la convention par lettre avec un préavis d'un mois, ou sans préavis en cas de manquement grave." },
        { t: "p", text: "Fait en deux exemplaires, à ______________, le ______________\n\nPour le propriétaire                                                       Pour l'association" },
      ] }; } },
  { id: "conv-intervenant", group: "Conventions", title: "Convention d'intervention (intervenant indépendant)", hint: "Pour un professeur facturant ses cours (auto-entrepreneur).", category: "CONVENTION", params: [{ k: "nom", label: "Intervenant(e)", def: "Claire Landon" }, { k: "tarif", label: "Tarif par séance (€)", type: "number", def: "40" }, { k: "debut", label: "Début", type: "date" }],
    async build(p) { const a = await getAsso(); return { title: `Convention d'intervention - ${p.nom}`, blocks: [
      { t: "title", text: "Convention de prestation d'enseignement" },
      { t: "p", text: `Entre l'association ${a.name}, représentée par ${a.president || "son président"},\net ${p.nom || "____________________"}, intervenant(e) indépendant(e), SIRET ____________________.` },
      { t: "p", text: `Objet : l'intervenant(e) assure des cours de yoga pour les adhérents de l'association, à partir du ${dayFr(p.debut)}, selon le planning convenu.\nRémunération : ${eurPdf(Number(p.tarif) || 0)} par séance, sur facture mensuelle. Les séances annulées par l'association moins de 48 h à l'avance sont dues.\nL'intervenant(e) justifie de sa qualification (diplôme, carte professionnelle d'éducateur sportif le cas échéant), de son assurance responsabilité civile professionnelle et accepte le contrôle d'honorabilité.\nLa convention peut être résiliée par chaque partie avec un préavis d'un mois.` },
      { t: "p", text: "Fait en deux exemplaires, à ______________, le ______________\n\nPour l'association                                                          L'intervenant(e)" },
    ] }; } },
];

export const docById = (id: string) => DOCS.find((d) => d.id === id);

export async function renderDoc(id: string, params: Record<string, string>) {
  const def = docById(id);
  if (!def) throw new Error("Document inconnu");
  const a = await getAsso();
  const { title, blocks } = await def.build(params);
  const pdf = await buildPdf(blocks, { footer: `${a.name} - association loi 1901${a.rna ? ` - RNA ${a.rna}` : ""} - ${seat(a)}` });
  return { pdf, title, def };
}

/** Échéancier type d'une association sportive (créé une fois, modifiable). */
export function defaultDeadlines(year: number) {
  const d = (m: number, day: number) => new Date(Date.UTC(m < 8 ? year + 1 : year, m, day, 10));
  return [
    { title: "Affiliation fédérale et licences de la saison", category: "ADHESIONS", dueDate: d(8, 30), notes: "Licences des adhérents et des intervenants." },
    { title: "Contrôle d'honorabilité des intervenants", category: "AUTRE", dueDate: d(9, 15), notes: "Obligatoire pour les éducateurs sportifs (art. L212-9 du code du sport)." },
    { title: "Pass'Sport : déclarer les bénéficiaires", category: "FINANCES", dueDate: d(10, 30), notes: "Sur Le Compte Asso, avant la date fixée par l'État." },
    { title: "Reçus fiscaux de l'année aux donateurs", category: "FINANCES", dueDate: d(0, 31), notes: "Avant les déclarations de revenus." },
    { title: "Dossiers de demande de subvention", category: "SUBVENTION", dueDate: d(1, 28), docKind: "fin-budget", notes: "Commune, département, ANS : vérifier les dates de chaque financeur." },
    { title: "Préparer et convoquer l'assemblée générale", category: "AG", dueDate: d(4, 20), docKind: "ag-convocation", notes: "Convocation au moins 15 jours avant (voir les statuts)." },
    { title: "Assemblée générale", category: "AG", dueDate: d(5, 10), docKind: "ag-pv", notes: "Rapports moral, d'activité et financier ; PV signé." },
    { title: "Déclarer les changements de dirigeants (3 mois après l'AG)", category: "PREFECTURE", dueDate: d(8, 10), docKind: "pref-dirigeants", notes: "Seulement si le bureau a changé." },
    { title: "Comptes rendus financiers des subventions reçues", category: "SUBVENTION", dueDate: d(5, 30), docKind: "fin-subvention", notes: "Dans les 6 mois suivant la fin de l'exercice." },
    { title: "Campagne de réinscription", category: "ADHESIONS", dueDate: d(5, 15), notes: "Adhésions › Proposer la réinscription." },
    { title: "Renouveler l'attestation d'assurance RC", category: "ASSURANCE", dueDate: d(0, 15), notes: "À transmettre à la mairie et au propriétaire des salles." },
    { title: "IFY : adhésions des enseignants et des élèves", category: "ADHESIONS", dueDate: d(8, 30), notes: "IFY Île-de-France : adhésion avant le 30 septembre (professeur 120 €, élève 18 € en 2026-2027). QS-SPORT, charte de déontologie ; diplôme à la première adhésion." },
    { title: "IFY : mettre à jour les cours dans l'annuaire", category: "ADHESIONS", dueDate: d(8, 15), notes: "Espace privé IFY : lieux et horaires de la saison." },
  ];
}
