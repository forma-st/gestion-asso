/**
 * Données de démonstration : une association de yoga avec ses cours du mercredi et du jeudi.
 * Comptes : admin@exemple.fr / admin1234 (bureau) · prof@exemple.fr / yoga12345 (intervenante) · julie.martin@exemple.fr / client1234 (adhérente)
 */
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "../src/lib/db";
import { fromParis } from "../src/lib/format";
import { generateSessions } from "../src/lib/sessions";
import { syncPaymentEntry } from "../src/lib/ledger";

const tok = () => randomBytes(18).toString("base64url");
const FIRST = ["Julie", "Camille", "Nathalie", "Sophie", "Isabelle", "Claire", "Marion", "Céline", "Hélène", "Anne", "Pauline", "Laure", "Valérie", "Christine", "Élodie", "Sandrine", "Thomas", "Nicolas", "Pierre", "Marc", "Françoise", "Martine", "Brigitte", "Monique", "Sylvie", "Agnès", "Lucie", "Emma", "Chloé", "Patrick"];
const LAST = ["MARTIN", "BERNARD", "DUBOIS", "THOMAS", "ROBERT", "RICHARD", "PETIT", "DURAND", "LEROY", "MOREAU", "SIMON", "LAURENT", "LEFEBVRE", "MICHEL", "GARCIA", "DAVID", "BERTRAND", "ROUX", "VINCENT", "FOURNIER", "MOREL", "GIRARD", "ANDRE", "MERCIER", "BLANC", "GUERIN", "BOYER", "GARNIER", "CHEVALIER", "FRANCOIS"];

async function main() {
  if (await db.user.count()) { console.log("Base déjà remplie : seed ignoré."); return; }
  await db.setting.upsert({ where: { key: "asso" }, update: {}, create: { key: "asso", value: JSON.stringify({
    name: "Souffle & Harmonie", shortName: "Souffle & Harmonie", tagline: "Yoga pour tous, au cœur du village", rna: "W751234567", city: "Montreuil-sur-Loir", postalCode: "49140", address: "12 place de la Mairie",
    email: "contact@souffle-harmonie.fr", phone: "06 12 34 56 78", president: "Marie Durand", treasurer: "Paul Lemoine", objet: "Favoriser la pratique du yoga et des activités de bien-être pour tous les publics.",
    heroTitle: "Respirez, bougez, partagez", heroText: "Hatha, vinyasa, yin et yoga doux : des cours pour tous les niveaux, le mercredi et le jeudi, dans une ambiance bienveillante.",
  }) } });

  const admin = await db.user.create({ data: { email: "admin@exemple.fr", name: "Marie Durand", role: "ADMIN", boardRole: "Présidente", passwordHash: await bcrypt.hash("admin1234", 12) } });
  const prof = await db.user.create({ data: { email: "prof@exemple.fr", name: "Claire Landon", role: "INTERVENANT", passwordHash: await bcrypt.hash("yoga12345", 12), phone: "06 98 76 54 32" } });
  await db.user.create({ data: { email: "tresorier@exemple.fr", name: "Paul Lemoine", role: "ADMIN", boardRole: "Trésorier" } });

  const prev = await db.season.create({ data: { label: "2025-2026", start: fromParis("2025-09-01"), end: fromParis("2026-08-31", "23:59"), openOnline: false } });
  const season = await db.season.create({ data: { label: "2026-2027", start: fromParis("2026-09-01"), end: fromParis("2027-08-31", "23:59"), current: true, openOnline: true } });
  const closures: [string, string, string][] = [["Vacances de la Toussaint", "2026-10-17", "2026-11-01"], ["Vacances de Noël", "2026-12-19", "2027-01-03"], ["Vacances d'hiver", "2027-02-13", "2027-02-28"], ["Vacances de printemps", "2027-04-10", "2027-04-25"], ["Été", "2027-07-01", "2027-08-31"]];
  for (const [label, a, b] of closures) await db.closure.create({ data: { seasonId: season.id, label, start: fromParis(a), end: fromParis(b, "23:59") } });

  const mk = (seasonId: string) => db.formula.createManyAndReturn({ data: [
    { seasonId, label: "Adhésion annuelle (assurance comprise)", kind: "ADHESION", price: 20, position: 0, description: "Obligatoire pour tous les adhérents." },
    { seasonId, label: "1 cours par semaine", kind: "COTISATION", price: 210, position: 1, description: "Environ 30 séances dans l'année." },
    { seasonId, label: "1 cours par semaine — tarif réduit", kind: "COTISATION", price: 170, reduced: true, position: 2, description: "Étudiants, demandeurs d'emploi, minima sociaux." },
    { seasonId, label: "Cours illimités", kind: "COTISATION", price: 330, position: 3, maxGroups: 4, description: "Tous les cours de la semaine." },
    { seasonId, label: "Carte 10 séances", kind: "CARTE", price: 110, position: 4, description: "Valable toute la saison, sur tous les cours." },
  ] });
  const [fAdh, f1, fRed, fAll] = await mk(season.id);
  const prevF = await mk(prev.id);

  const salle = await db.facility.create({ data: { name: "Salle polyvalente", owner: "Mairie de Montreuil-sur-Loir", address: "Rue des Écoles", city: "Montreuil-sur-Loir", contactName: "Service vie associative", contactPhone: "02 41 00 00 00", access: "Clé à récupérer à l'accueil de la mairie. Code alarme : voir le bureau. Tapis rangés dans le placard du fond.", capacity: 25 } });
  const dojo = await db.facility.create({ data: { name: "Dojo municipal", owner: "Communauté de communes", city: "Seiches-sur-le-Loir", access: "Badge prêté par la mairie. Chaussures interdites sur les tatamis.", capacity: 18 } });
  await db.agreement.create({ data: { facilityId: salle.id, title: "Convention de mise à disposition 2026-2027", startDate: fromParis("2026-09-01"), endDate: fromParis("2027-07-05"), slots: "Mercredi 18h-21h30, jeudi 9h-11h hors vacances scolaires", fee: 0 } });
  await db.agreement.create({ data: { facilityId: dojo.id, title: "Convention dojo 2025-2026", startDate: fromParis("2025-09-01"), endDate: fromParis("2026-12-31"), slots: "Jeudi 18h-20h", fee: 150 } });

  const G = [
    { name: "Hatha du mercredi", activity: "Hatha yoga", level: "Tous niveaux", weekday: 3, startTime: "18:30", endTime: "19:45", facilityId: salle.id, capacity: 20, color: "#3f6f5e", description: "Postures tenues, respiration et relaxation finale. Idéal pour débuter." },
    { name: "Vinyasa du mercredi", activity: "Vinyasa", level: "Intermédiaire", weekday: 3, startTime: "20:00", endTime: "21:15", facilityId: salle.id, capacity: 18, color: "#b5573b", description: "Enchaînements dynamiques synchronisés sur le souffle." },
    { name: "Yoga doux du jeudi matin", activity: "Yoga doux", level: "Seniors, reprise", weekday: 4, startTime: "09:30", endTime: "10:45", facilityId: salle.id, capacity: 15, color: "#6b4f8a", description: "Mouvements adaptés, travail sur chaise possible." },
    { name: "Yin du jeudi soir", activity: "Yin yoga", level: "Tous niveaux", weekday: 4, startTime: "18:30", endTime: "19:45", facilityId: dojo.id, capacity: 14, color: "#2f5d7c", description: "Postures longues au sol pour relâcher les tensions." },
  ];
  const groups = [];
  for (const g of G) {
    groups.push(await db.group.create({ data: { ...g, seasonId: season.id, intervenantId: prof.id } }));
    await db.group.create({ data: { ...g, seasonId: prev.id, intervenantId: prof.id } });
  }
  for (const g of groups) await generateSessions(g.id, season.start);
  const prevGroups = await db.group.findMany({ where: { seasonId: prev.id } });

  const members = [];
  for (let i = 0; i < 30; i++) {
    const firstName = FIRST[i], lastName = LAST[i];
    const email = i === 0 ? "julie.martin@exemple.fr" : `${firstName.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}.${lastName.toLowerCase()}@exemple.fr`;
    const m = await db.member.create({ data: { firstName, lastName, email, phone: `06 ${String(10 + i).padStart(2, "0")} ${String(20 + i * 2).padStart(2, "0")} 45 67`, birthDate: fromParis(`${1955 + ((i * 7) % 45)}-0${1 + (i % 9)}-1${i % 9}`), city: i % 3 ? "Montreuil-sur-Loir" : "Seiches-sur-le-Loir", postalCode: "49140", address: `${i + 3} rue des Tilleuls`, emergencyName: "Conjoint", emergencyPhone: "06 00 00 00 00", imageConsent: i % 4 !== 0, rgpdConsentAt: new Date(), healthDocAt: i % 6 === 5 ? null : fromParis("2026-09-0" + (1 + (i % 8))) } });
    members.push(m);
  }
  await db.member.updateMany({ where: { id: { in: [members[4].id, members[16].id] } }, data: { householdId: members[4].id } });
  await db.user.create({ data: { email: "julie.martin@exemple.fr", name: "Julie MARTIN", role: "ADHERENT", memberId: members[0].id, passwordHash: await bcrypt.hash("client1234", 12) } });

  // saison précédente : 26 adhérents validés (pour la campagne de réinscription)
  for (const [i, m] of members.slice(0, 26).entries()) {
    const pf = [prevF[0], i % 5 === 0 ? prevF[2] : prevF[1]];
    const ms = await db.membership.create({ data: { memberId: m.id, seasonId: prev.id, status: "VALIDEE", lines: JSON.stringify(pf.map((f) => ({ formulaId: f.id, label: f.label, price: f.price }))), total: pf.reduce((a, f) => a + f.price, 0), validatedAt: fromParis("2025-09-20"), token: tok() } });
    const p = await db.payment.create({ data: { membershipId: ms.id, label: "Adhésion", amount: ms.total, method: i % 3 ? "CHEQUE" : "ESPECES", paidAt: fromParis("2025-09-20"), depositedAt: fromParis("2025-09-25"), token: tok(), receiptNumber: `ATT-2025-${String(i + 1).padStart(4, "0")}` } });
    await syncPaymentEntry(p.id);
    await db.enrollment.create({ data: { memberId: m.id, groupId: prevGroups[i % 4].id } });
  }

  // saison en cours : 24 adhésions (dont paiements en 3 chèques, HelloAsso, Pass'Sport), 2 en attente, 1 préinscription
  const methods = ["CHEQUE", "HELLOASSO", "ESPECES", "CHEQUE", "VIREMENT", "CHEQUES_VACANCES"];
  for (const [i, m] of members.slice(0, 27).entries()) {
    const fs = [fAdh, i % 7 === 0 ? fAll : i % 5 === 0 ? fRed : f1];
    const total = fs.reduce((a, f) => a + f.price, 0);
    const status = i >= 26 ? "PREINSCRIPTION" : i >= 24 ? "EN_ATTENTE" : "VALIDEE";
    const ms = await db.membership.create({ data: { memberId: m.id, seasonId: season.id, status, source: i % 4 === 1 ? "SITE" : i >= 26 ? "RENOUVELLEMENT" : "BUREAU", lines: JSON.stringify(fs.map((f) => ({ formulaId: f.id, label: f.label, price: f.price }))), total, discount: m.householdId && i === 16 ? 21 : 0, validatedAt: status === "VALIDEE" ? fromParis("2026-09-15") : null, token: tok() } });
    const g1 = groups[i % 4];
    await db.enrollment.create({ data: { memberId: m.id, groupId: g1.id, status: status === "PREINSCRIPTION" ? "ESSAI" : "ACTIF" } });
    if (fs[1] === fAll) await db.enrollment.create({ data: { memberId: m.id, groupId: groups[(i + 1) % 4].id } });
    if (status !== "VALIDEE") continue;
    const method = methods[i % methods.length];
    if (method === "CHEQUE" && i % 2 === 0) {
      const part = Math.floor((total / 3) * 100) / 100;
      const dues = ["2026-10-05", "2027-01-05", "2027-04-05"];
      for (const [k, d] of dues.entries()) {
        const p = await db.payment.create({ data: { membershipId: ms.id, label: `Échéance ${k + 1}/3`, amount: k === 2 ? Math.round((total - part * 2) * 100) / 100 : part, method, reference: `${1234560 + i * 3 + k}`, dueDate: fromParis(d), paidAt: k === 0 ? fromParis(d) : null, depositedAt: k === 0 ? fromParis("2026-10-08") : null, token: tok(), receiptNumber: k === 0 ? `ATT-2026-${String(i * 3 + k + 1).padStart(4, "0")}` : null } });
        await syncPaymentEntry(p.id);
      }
    } else {
      if (i === 3) await db.payment.create({ data: { membershipId: ms.id, label: "Pass'Sport", amount: 50, method: "PASS_SPORT", reference: "PS7K2M9Q4X", token: tok() } });
      const p = await db.payment.create({ data: { membershipId: ms.id, label: "Adhésion", amount: total - (i === 3 ? 50 : 0) - ms.discount, method, reference: method === "CHEQUE" ? `${7654300 + i}` : null, paidAt: fromParis(`2026-09-${String(10 + (i % 15)).padStart(2, "0")}`), depositedAt: method === "CHEQUE" && i % 3 === 0 ? null : fromParis("2026-09-30"), externalRef: method === "HELLOASSO" ? `HA:${900000 + i}` : null, token: tok(), receiptNumber: `ATT-2026-${String(100 + i).padStart(4, "0")}` } });
      await syncPaymentEntry(p.id);
    }
  }

  // présences sur les séances passées et réponses oui / non pour les prochaines
  const sessions = await db.session.findMany({ where: { groupId: { in: groups.map((g) => g.id) } }, include: { group: { include: { enrollments: { where: { status: "ACTIF" } } } } }, orderBy: { start: "asc" } });
  const now = new Date();
  for (const s of sessions) {
    if (s.start < now) {
      await db.attendance.createMany({ data: s.group!.enrollments.map((e, k) => ({ sessionId: s.id, memberId: e.memberId, present: (k + s.start.getDate()) % 5 !== 0, markedBy: "Claire Landon", markedAt: s.end })), skipDuplicates: true });
    } else if (+s.start - +now < 8 * 864e5) {
      await db.rsvp.createMany({ data: s.group!.enrollments.filter((_, k) => k % 3 !== 2).map((e, k) => ({ sessionId: s.id, memberId: e.memberId, answer: k % 4 === 3 ? "NON" : "OUI" })), skipDuplicates: true });
    }
  }

  // messagerie : un fil par cours + annonces
  const ann = await db.channel.create({ data: { name: "Annonces", kind: "ANNONCES", adminsOnly: true, description: "Les informations officielles du bureau." } });
  const all = await db.user.findMany({ select: { id: true } });
  await db.channelMember.createMany({ data: all.map((u) => ({ channelId: ann.id, userId: u.id })) });
  await db.message.create({ data: { channelId: ann.id, userId: admin.id, body: "Bienvenue sur notre nouvel espace en ligne ! Vous pouvez y indiquer si vous venez au prochain cours, discuter avec votre groupe et retrouver vos attestations.", pinned: true } });
  const julie = await db.user.findUniqueOrThrow({ where: { email: "julie.martin@exemple.fr" } });
  for (const g of groups) {
    const ch = await db.channel.create({ data: { name: g.name, kind: "GROUP", groupId: g.id } });
    const users = [prof.id, admin.id, ...(g.id === groups[0].id ? [julie.id] : [])];
    await db.channelMember.createMany({ data: [...new Set(users)].map((userId) => ({ channelId: ch.id, userId })) });
    if (g.id === groups[0].id) {
      await db.message.create({ data: { channelId: ch.id, userId: prof.id, body: "Bonsoir à toutes et à tous ! Mercredi prochain on travaille les ouvertures de hanches : pensez à prendre un coussin 🧘" } });
      await db.message.create({ data: { channelId: ch.id, userId: julie.id, body: "Super, merci Claire ! Je serai là." } });
    }
  }

  // événements, actualités, documents, dépenses
  const telethon = await db.event.create({ data: { title: "Téléthon 2026 : yoga solidaire", description: "Une heure de yoga ouverte à tous au profit de l'AFM-Téléthon. Participation libre (5 € conseillés), tapis prêtés. Nous cherchons aussi des bénévoles pour la buvette !", start: fromParis("2026-12-05", "10:00"), end: fromParis("2026-12-05", "12:00"), location: "Salle polyvalente", price: 5, capacity: 40, volunteersNeeded: 4 } });
  await db.eventRegistration.createMany({ data: [{ eventId: telethon.id, name: "Julie MARTIN", email: "julie.martin@exemple.fr", memberId: members[0].id, seats: 2, amount: 10 }, { eventId: telethon.id, name: "Camille BERNARD", memberId: members[1].id, volunteer: true, note: "buvette" }, { eventId: telethon.id, name: "Jean Voisin", email: "jean@exemple.fr", seats: 1, amount: 5 }] });
  await db.event.create({ data: { title: "Stage yoga nidra et sons", description: "Un samedi matin pour découvrir le yoga nidra, accompagné de bols chantants.", start: fromParis("2027-01-23", "09:30"), end: fromParis("2027-01-23", "12:30"), location: "Dojo municipal", price: 25, capacity: 16 } });
  await db.event.create({ data: { title: "Assemblée générale", description: "Bilan de la saison, élection du bureau, pot de l'amitié.", start: fromParis("2027-06-17", "19:00"), end: fromParis("2027-06-17", "21:00"), location: "Salle polyvalente", publicVisible: false, openRegistration: false } });
  await db.news.create({ data: { title: "C'est la rentrée !", body: "Les cours ont repris le mercredi 9 septembre. Il reste quelques places dans le cours de yoga doux du jeudi matin : venez essayer !", date: fromParis("2026-09-02") } });
  await db.page.create({ data: { slug: "le-yoga", title: "Le yoga", position: 1, body: "Le yoga est une pratique qui associe postures, respiration et attention.\n\n## Nos styles\n- Hatha : postures tenues, idéal pour débuter\n- Vinyasa : plus dynamique\n- Yin : postures longues et douces\n- Yoga doux : adapté aux seniors et à la reprise\n\n## Que faut-il apporter ?\nUne tenue souple, une petite couverture pour la relaxation. Les tapis sont prêtés." } });
  await db.document.createMany({ data: [
    { title: "Statuts de l'association", category: "STATUTS", visibility: "ADHERENTS", fileUrl: "/p/le-yoga", date: fromParis("2019-06-01") },
    { title: "Attestation d'assurance RC 2026-2027", category: "ASSURANCE", visibility: "BUREAU", fileUrl: "/p/le-yoga", expiresAt: fromParis("2026-12-31"), date: fromParis("2026-01-01") },
    { title: "Règlement intérieur", category: "REGLEMENT", visibility: "PUBLIC", fileUrl: "/p/le-yoga", date: fromParis("2024-06-15") },
  ] });
  await db.entry.createMany({ data: [
    { date: fromParis("2026-09-30"), label: "Facture intervenante — septembre", amount: -480, category: "604", account: "BANQUE", method: "VIREMENT" },
    { date: fromParis("2026-10-31"), label: "Facture intervenante — octobre", amount: -360, category: "604", account: "BANQUE", method: "VIREMENT" },
    { date: fromParis("2026-09-15"), label: "Assurance RC MAIF", amount: -95, category: "616", account: "BANQUE", method: "PRELEVEMENT" },
    { date: fromParis("2026-10-02"), label: "Achat 6 tapis et briques", amount: -142.8, category: "606", account: "BANQUE", method: "CB" },
    { date: fromParis("2026-11-05"), label: "Subvention municipale", amount: 300, category: "74", account: "BANQUE", method: "VIREMENT" },
    { date: fromParis("2026-10-31"), label: "Frais de tenue de compte", amount: -6.5, category: "627", account: "BANQUE", method: "PRELEVEMENT" },
  ] });
  await db.setting.create({ data: { key: "compta.opening", value: JSON.stringify({ BANQUE: 2350, CAISSE: 85, date: "2026-09-01" }) } });
  await db.notification.create({ data: { userId: admin.id, type: "SYSTEM", title: "Bienvenue ! Complétez la fiche de l'association dans Réglages." } });
  console.log("Seed ✓", { members: members.length, sessions: sessions.length });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
