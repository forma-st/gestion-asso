import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { ageAt, date } from "@/lib/format";
import { buildPdf, eurPdf, pdfResponse } from "@/lib/pdf";
import { balances, incomeStatement } from "@/lib/accounting";
import { seasonStats } from "@/lib/stats";

/** Kit d'assemblée générale : convocation, feuille d'émargement des membres votants, rapport financier, trame de PV. */
export async function GET() {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const a = await getAsso();
  const season = await currentSeason();
  const voters = season ? await db.member.findMany({ where: { archived: false, memberships: { some: { seasonId: season.id, status: "VALIDEE" } } }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }) : [];
  const adults = voters.filter((m) => (ageAt(m.birthDate) ?? 18) >= 16);
  const st = season ? await incomeStatement(season.start, season.end) : null;
  const bal = await balances();
  // rapport d'activité : chiffres de la saison et inventaire du matériel, à compléter du rapport moral
  const act = season ? await seasonStats(season.id) : null;
  const gear = await db.equipment.findMany({ where: { status: { not: "REFORME" } }, include: { holder: { select: { name: true } } }, orderBy: { name: "asc" } });
  const pdf = await buildPdf([
    { t: "title", text: "Convocation à l'assemblée générale ordinaire" },
    { t: "p", text: `Madame, Monsieur, cher(e) adhérent(e),\n\nNous avons le plaisir de vous convier à l'assemblée générale ordinaire de ${a.name} qui se tiendra le ____ / ____ / ________ à ____ h ____, à l'adresse suivante : ______________________________________________.` },
    { t: "p", text: "Ordre du jour :\n1. Rapport moral du président\n2. Rapport d'activité de la saison\n3. Rapport financier et approbation des comptes\n4. Quitus au bureau\n5. Montant des cotisations de la saison prochaine\n6. Élection / renouvellement des membres du bureau\n7. Questions diverses" },
    { t: "p", text: "Si vous ne pouvez pas être présent(e), vous pouvez vous faire représenter par un autre membre en lui remettant le pouvoir ci-dessous. Les candidatures au bureau sont à adresser au président avant l'assemblée.", size: 9 },
    { t: "p", text: "POUVOIR - Je soussigné(e) ____________________________ donne pouvoir à ____________________________ pour me représenter et voter en mon nom lors de l'assemblée générale du ____ / ____ / ________.\nFait à ______________, le ______________   Signature (précédée de « bon pour pouvoir ») :", size: 9 },
    { t: "sign", label: `Le président, ${a.president}` },
    { t: "space", h: 400 },
    { t: "title", text: "Feuille d'émargement - membres votants" },
    { t: "p", text: `${adults.length} membre(s) à jour de cotisation (saison ${season?.label ?? ""}). Quorum éventuel prévu par les statuts : ________`, size: 9 },
    { t: "table", head: ["Nom", "Prénom", "Pouvoir donné à", "Signature"], widths: [140, 110, 125, 120], rows: adults.map((m) => [m.lastName, m.firstName, "", ""]) },
    ...(act ? [
      { t: "title" as const, text: "Rapport d'activité" },
      { t: "kv" as const, rows: [["Adhérents", `${act.total} (${act.newcomers} nouveaux, ${act.renewed} réinscrits${act.retention != null ? `, fidélité ${Math.round(act.retention * 100)} %` : ""})`], ["Mineurs", String(act.minors)], ["Heures de bénévolat", String(Math.round(act.volunteerHours))]] as [string, string][] },
      { t: "table" as const, head: ["Cours", "Inscrits", "Séances", "Présence moyenne"], widths: [215, 80, 80, 120], right: [1, 2, 3], rows: act.attendance.map((g) => [g.name, String(g.enrolled), String(g.held), g.pointed ? `${g.avg.toFixed(1)} pers.` : "-"]) },
      ...(act.events.length ? [{ t: "table" as const, head: ["Événement", "Participants", "Bénévoles"], widths: [295, 100, 100], right: [1, 2], rows: act.events.map((e) => [e.title, String(e.participants), String(e.volunteers)]) }] : []),
    ] : []),
    ...(gear.length ? [
      { t: "title" as const, text: "Inventaire du matériel" },
      { t: "table" as const, head: ["Matériel", "Qté", "Où / chez qui", "Valeur"], widths: [190, 45, 170, 90], right: [1, 3], rows: [...gear.map((x) => [x.name, String(x.quantity), x.holder?.name ?? x.holderName ?? "rangé", x.unitPrice ? eurPdf(x.unitPrice * x.quantity) : "-"]), ["Total (valeur d'achat)", "", "", eurPdf(gear.reduce((n, x) => n + (x.unitPrice ?? 0) * x.quantity, 0))]] },
    ] : []),
    { t: "title", text: "Rapport financier" },
    { t: "p", text: `Saison ${season?.label ?? ""} (du ${season ? date(season.start) : ""} au ${season ? date(season.end) : ""}) - comptabilité de trésorerie.`, size: 9 },
    { t: "table", head: ["Recettes", "Montant"], widths: [395, 100], right: [1], rows: [...(st?.recettes.map((r) => [`${r.id} - ${r.label}`, eurPdf(r.amount)]) ?? []), ["Total recettes", eurPdf(st?.totalR ?? 0)]] },
    { t: "table", head: ["Dépenses", "Montant"], widths: [395, 100], right: [1], rows: [...(st?.depenses.map((r) => [`${r.id} - ${r.label}`, eurPdf(r.amount)]) ?? []), ["Total dépenses", eurPdf(st?.totalD ?? 0)]] },
    { t: "kv", rows: [["Résultat de la saison", eurPdf(st?.result ?? 0)], ["Solde banque", eurPdf(bal.BANQUE)], ["Solde caisse", eurPdf(bal.CAISSE)]] },
    { t: "title", text: "Procès-verbal (trame)" },
    { t: "p", text: `L'an ________, le ____________, les membres de l'association ${a.name} se sont réunis en assemblée générale ordinaire, sur convocation du président. ____ membres présents et ____ représentés sur ${adults.length}. L'assemblée est présidée par ____________________, assisté(e) de ____________________ comme secrétaire de séance.` },
    { t: "p", text: "Résolution 1 - Rapport moral : adopté à ____ voix pour, ____ contre, ____ abstentions.\nRésolution 2 - Comptes de l'exercice et quitus : adoptés à ____ voix pour, ____ contre, ____ abstentions.\nRésolution 3 - Cotisations : ________________________________ adoptée à ____ voix.\nRésolution 4 - Élection du bureau : ______________________________________________.\n\nL'ordre du jour étant épuisé, la séance est levée à ____ h ____." },
    { t: "p", text: "Le président                                                              Le secrétaire de séance" },
  ], { footer: `${a.name} - Changement de dirigeants ou de statuts : à déclarer dans les 3 mois sur lecompteasso.associations.gouv.fr` });
  return pdfResponse(pdf, `kit-AG-${season?.label ?? ""}.pdf`);
}
