// Données d'essai sport santé (fictives) pour la démonstration locale.
import { PrismaClient } from "@prisma/client";
import { sdb, seal } from "../src/lib/sante";
import { generateSessions } from "../src/lib/sessions";
const db = new PrismaClient();
(async () => {
  await db.user.updateMany({ where: { email: "admin@exemple.fr" }, data: { santeAccess: true } });
  // créneau sport santé d'essai, avec ses séances et la personne d'essai inscrite
  if (!(await db.group.count({ where: { apa: true } }))) {
    const season = await db.season.findFirst({ where: { current: true } });
    if (season) {
      const g = await db.group.create({ data: { seasonId: season.id, name: "Gym santé du lundi", activity: "Activité physique adaptée", level: "Sur prescription", weekday: 1, startTime: "10:00", endTime: "11:00", capacity: 10, color: "#0f766e", publicVisible: false, apa: true } });
      await generateSessions(g.id, new Date("2026-11-01"));
      const o = await sdb.beneficiary.findFirst({ orderBy: { createdAt: "asc" } });
      if (o) await sdb.beneficiary.update({ where: { id: o.id }, data: { groupIds: g.id } });
    }
  }
  if (await sdb.beneficiary.count()) return console.log("déjà là");
  const b = await sdb.beneficiary.create({ data: { status: "EN_COURS", startAt: new Date("2026-09-10"), consentAt: new Date("2026-09-10"), formToken: "essai-questionnaire",
    enc: seal({ firstName: "Odile", lastName: "Essai", birthDate: "1956-04-12", sex: "F", origin: "PRESCRIPTION", prescriber: "Dr Fictif", prescriptionDate: "2026-09-01", prescriptionMonths: 6, pathologies: ["HTA", "LOMBALGIE"], treatments: "Bêtabloquant", limits: { loco: 1, cere: 0, senso: 1 }, goals: "Marcher 30 min sans douleur", consentData: true, consentReport: true }) } });
  await sdb.assessment.create({ data: { beneficiaryId: b.id, kind: "INITIAL", date: new Date("2026-09-10"), enc: seal({ qaap: [true, false, false, false, true, true, false], vigorous: 0, moderate: 2, pain: 5, height: 162, weight: 74, waist: 92, hrRest: 68, tests: { tm6: 390, chair5: 16.2, tug: 11.5, unipodal: 4, grip: 18, reach: -6 }, feel: { tm6: "Difficile" }, comment: "Appréhension à se relever du sol." }) } });
  await sdb.assessment.create({ data: { beneficiaryId: b.id, kind: "M3", date: new Date("2026-12-10"), enc: seal({ pain: 3, height: 162, weight: 72, tests: { tm6: 445, chair5: 13.4, tug: 10.1, unipodal: 7, grip: 19, reach: -2 } }) } });
  for (const [d, p] of [["2026-11-26", true], ["2026-12-03", true], ["2026-12-10", false]] as const)
    await sdb.sessionLog.create({ data: { beneficiaryId: b.id, date: new Date(d), present: p, enc: seal(p ? { borg: 12, pain: 3, tolerance: "Bonne" } : { note: "rendez-vous médical" }) } });
  await sdb.inquiry.create({ data: { enc: seal({ firstName: "Marc", lastName: "Exemple", phone: "06 00 00 00 00", origin: "MSS", message: "Disponible le jeudi matin." }) } });
  console.log("ok");
})().finally(() => process.exit(0));
