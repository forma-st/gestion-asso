import { db } from "./db";
import { notify } from "./notify";
import { generateSessions } from "./sessions";
import { eur, longDate, time } from "./format";
import { getAsso } from "./association";
import { runMonthlyBilling } from "./billing";
import { qontoConfigured, qontoSync } from "./bank";
import { lucrativeRevenue, sendInvoiceMail } from "./invoices";
import { sendMail } from "./mail";
import { baseUrl } from "./urls";

/** Ne fait une action qu'une fois (clé mémorisée) : évite de relancer chaque jour la même alerte. */
async function once(key: string, fn: () => Promise<unknown>) {
  if (await db.setting.findUnique({ where: { key: `done:${key}` } })) return false;
  await fn();
  await db.setting.create({ data: { key: `done:${key}`, value: new Date().toISOString() } });
  return true;
}

/** Tâches quotidiennes (Vercel Cron, 7 h) : séances, rappels « tu viens ? », échéances administratives. */
export async function runDaily() {
  const now = new Date();
  const out: Record<string, number> = {};
  const admins = (await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);
  // 1. séances : la saison reste toujours remplie (nouveaux cours, fermetures ajoutées)
  try {
  const groups = await db.group.findMany({ where: { active: true, season: { end: { gte: now } } }, select: { id: true } });
  out.sessions = 0;
  for (const g of groups) out.sessions += await generateSessions(g.id);
  } catch (e) { console.error("daily étape 1", e); }

  // 2. veille de cours : « Vous venez demain ? » à ceux qui n'ont pas répondu
  try {
  const tomorrow = await db.session.findMany({ where: { status: "PREVUE", start: { gte: new Date(+now + 12 * 3600e3), lte: new Date(+now + 36 * 3600e3) }, groupId: { not: null } }, include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { include: { user: { select: { id: true } } } } } } } }, rsvps: { select: { memberId: true } } } });
  out.rappels = 0;
  for (const s of tomorrow) {
    const ids = s.group!.enrollments.filter((e) => !s.rsvps.some((r) => r.memberId === e.memberId)).map((e) => e.member.user?.id);
    await once(`rsvp:${s.id}`, () => notify(ids, { type: "EVENT", title: `${s.group!.name} : vous venez ${longDate(s.start)} à ${time(s.start)} ?`, body: "Répondez en un geste : je viens / absent(e).", link: "/espace" }));
    out.rappels += ids.filter(Boolean).length;
  }
  } catch (e) { console.error("daily étape 2", e); }

  // 3. échéances administratives (60 et 15 jours avant) pour le bureau
  try {
  for (const days of [60, 15]) {
    const lim = new Date(+now + days * 864e5);
    for (const a of await db.agreement.findMany({ where: { endDate: { gte: now, lte: lim } }, include: { facility: true } }))
      await once(`ag:${a.id}:${days}`, () => notify(admins, { type: "SYSTEM", title: `Convention « ${a.facility.name} » : fin le ${longDate(a.endDate!)}`, body: "Pensez à demander son renouvellement à la mairie.", link: `/gestion/installations/${a.facilityId}` }));
    for (const d of await db.document.findMany({ where: { expiresAt: { gte: now, lte: lim }, category: { not: "CONVENTION" } } }))
      await once(`doc:${d.id}:${days}`, () => notify(admins, { type: "SYSTEM", title: `${d.title} : échéance le ${longDate(d.expiresAt!)}`, link: "/gestion/documents" }));
  }
  } catch (e) { console.error("daily étape 3", e); }

  // 4. chèques dont la date d'encaissement est arrivée
  try {
  const cheques = await db.payment.count({ where: { method: "CHEQUE", paidAt: null, dueDate: { lte: now } } });
  if (cheques) await once(`cheques:${now.toISOString().slice(0, 10)}`, () => notify(admins, { type: "SYSTEM", title: `${cheques} chèque(s) à encaisser`, link: "/gestion/paiements" }));
  } catch (e) { console.error("daily étape 4", e); }

  // 5. RGPD : fiches sans adhésion depuis 3 ans signalées pour suppression (une fois par an)
  try {
  const old = await db.member.count({ where: { createdAt: { lt: new Date(+now - 3 * 365 * 864e5) }, memberships: { none: { createdAt: { gte: new Date(+now - 3 * 365 * 864e5) } } } } });
  if (old) await once(`rgpd:${now.getFullYear()}`, () => notify(admins, { type: "SYSTEM", title: `RGPD : ${old} fiche(s) d'anciens adhérents de plus de 3 ans`, body: "Durée de conservation conseillée dépassée : archivez ou effacez-les.", link: "/gestion/adherents?f=anciens" }));
  } catch (e) { console.error("daily étape 5", e); }

  // 6. facturation récurrente : le mois écoulé est facturé le jour prévu de chaque contrat
  try {
  out.factures = await runMonthlyBilling(now);
  const drafts = await db.invoice.count({ where: { status: "BROUILLON", contractId: { not: null } } });
  if (drafts) await once(`drafts:${now.toISOString().slice(0, 7)}`, () => notify(admins, { type: "SYSTEM", title: `${drafts} facture(s) mensuelle(s) à vérifier et émettre`, link: "/gestion/facturation" }));
  } catch (e) { console.error("daily étape 6", e); }

  // 7. banque : synchronisation Qonto (si configurée)
  try {
  if (qontoConfigured()) { const r = await qontoSync(); out.banque = "result" in r && r.result ? r.result.read : 0; }
  } catch (e) { console.error("daily étape 7", e); }

  // 8. prélèvements à préparer dans les 10 jours
  try {
  const debits = await db.payment.count({ where: { method: "PRELEVEMENT", paidAt: null, batchId: null, rejectedAt: null, dueDate: { lte: new Date(+now + 10 * 864e5) } } });
  if (debits) await once(`prlv:${now.toISOString().slice(0, 10)}`, () => notify(admins, { type: "SYSTEM", title: `${debits} prélèvement(s) SEPA à préparer`, body: "Préparez la remise et déposez le fichier dans la banque en ligne.", link: "/gestion/banque" }));
  } catch (e) { console.error("daily étape 8", e); }

  // 9. relances automatiques (factures en retard : J+7 puis J+21 ; adhésions non finalisées : tous les 14 jours, 3 fois)
  try {
  const a = await getAsso();
  out.relances = 0;
  if (a.autoReminders) {
    const late = await db.invoice.findMany({ where: { kind: "FACTURE", status: "EMISE", dueDate: { lt: new Date(+now - 7 * 864e5) }, clientEmail: { not: null }, paymentMethod: { not: "PRELEVEMENT" } } });
    for (const inv of late) {
      const step = inv.dueDate! < new Date(+now - 21 * 864e5) ? 2 : 1;
      if (await once(`relance-fac:${inv.id}:${step}`, () => sendInvoiceMail(inv.id, true))) out.relances++;
    }
    const pend = await db.membership.findMany({ where: { status: { in: ["EN_ATTENTE", "PREINSCRIPTION"] }, token: { not: null }, createdAt: { lt: new Date(+now - 14 * 864e5) }, season: { end: { gte: now } }, member: { email: { not: null } } }, include: { member: true, season: true } });
    for (const m of pend) {
      const n = Math.floor((+now - +m.createdAt) / (14 * 864e5));
      if (n > 3) continue;
      if (await once(`relance-adh:${m.id}:${n}`, () => sendMail({ to: m.member.email!, subject: `${a.name} : votre adhésion ${m.season.label}`, text: `Bonjour ${m.member.firstName},\n\n${m.status === "PREINSCRIPTION" ? "Votre réinscription n'est pas encore confirmée." : "Il reste un règlement à finaliser pour votre adhésion."}\n\nTout se fait ici : ${baseUrl()}/renouveler/${m.token}\n\nMerci !\n${a.name}` }))) out.relances++;
    }
  }
  } catch (e) { console.error("daily étape 9", e); }

  // 9 bis. suivi des personnes (mêmes réglages que les relances) : après un essai, carte presque finie,
  // certificat bientôt périmé, contacts du forum sans adhésion. Chaque message ne part qu'une fois.
  try {
  const a = await getAsso();
  out.suivi = 0;
  if (a.autoReminders) {
    const sign = `\n\nÀ bientôt,\n${a.name}`;
    const send = async (key: string, to: string | null | undefined, subject: string, text: string) => { if (to && (await once(key, () => sendMail({ to, replyTo: a.email || null, subject: `${a.name} : ${subject}`, text: text + sign })))) out.suivi++; };
    // a. le lendemain d'un cours d'essai, sans adhésion : invitation à adhérer
    const trials = await db.rsvp.findMany({ where: { answer: "OUI", session: { end: { gte: new Date(+now - 48 * 3600e3), lte: new Date(+now - 12 * 3600e3) }, status: "PREVUE", group: { enrollments: { some: { status: "ESSAI" } } } } }, include: { member: { include: { memberships: { select: { seasonId: true } }, enrollments: { select: { groupId: true, status: true } } } }, session: { include: { group: { select: { id: true, name: true, seasonId: true } } } } } });
    for (const r of trials) {
      const g = r.session.group; if (!g) continue;
      if (!r.member.enrollments.some((e) => e.groupId === g.id && e.status === "ESSAI") || r.member.memberships.some((x) => x.seasonId === g.seasonId)) continue;
      await send(`essai-suivi:${r.memberId}:${g.id}`, r.member.email, "votre cours d'essai", `Bonjour ${r.member.firstName},\n\nMerci d'être venu(e) au cours ${g.name}. Nous espérons qu'il vous a plu !\nPour continuer, l'adhésion se fait en ligne en quelques minutes : ${baseUrl()}/adhesion\nUne question sur les cours ou les tarifs ? Répondez simplement à ce message.`);
    }
    // b. carte de séances : plus qu'une séance
    for (const c of await db.sessionCard.findMany({ where: { status: "ACTIVE" }, include: { member: { select: { firstName: true, email: true } } } })) {
      const left = c.total - c.used;
      if (left <= 1) await send(`carte:${c.id}:${left}`, c.member.email, left ? "plus qu'une séance sur votre carte" : "votre carte de séances est terminée", `Bonjour ${c.member.firstName},\n\n${left ? "Il vous reste une séance" : "Vous avez utilisé toutes les séances"} sur votre ${c.label}.\nPour en reprendre une, adressez-vous à l'intervenant(e) au prochain cours ou répondez à ce message.`);
    }
    // c. certificat ou attestation de santé qui expire dans le mois (adhérents de la saison en cours)
    const years = Number(a.healthYears) || 3;
    const season = await db.season.findFirst({ where: { start: { lte: now }, end: { gte: now } } });
    if (season) {
      const limit = new Date(+now - years * 365 * 864e5 + 30 * 864e5);
      for (const m of await db.member.findMany({ where: { archived: false, clientId: null, healthDocAt: { lt: limit }, memberships: { some: { seasonId: season.id, status: "VALIDEE" } } }, select: { id: true, firstName: true, email: true } }))
        await send(`sante:${m.id}:${season.id}`, m.email, "votre certificat ou attestation de santé", `Bonjour ${m.firstName},\n\nVotre certificat médical (ou attestation de santé) arrive en fin de validité. Merci de nous en remettre un nouveau, ou de remplir l'attestation depuis votre espace : ${baseUrl()}/espace`);
    }
    // d. contacts pris au forum des associations, 15 jours après, s'ils n'ont pas adhéré
    for (const r of await db.eventRegistration.findMany({ where: { volunteer: false, email: { not: null }, event: { kind: "FORUM", end: { lte: new Date(+now - 15 * 864e5), gte: new Date(+now - 60 * 864e5) } } }, include: { event: { select: { title: true } } } })) {
      if (await db.member.findFirst({ where: { email: r.email!, memberships: { some: {} } }, select: { id: true } })) continue;
      await send(`forum:${r.id}`, r.email, "suite à notre rencontre au forum", `Bonjour,\n\nVous êtes passé(e) à notre stand au ${r.event.title}. Le premier cours est offert : réservez votre séance d'essai ici : ${baseUrl()}/essai\nEt pour adhérer directement : ${baseUrl()}/adhesion`);
    }
  }
  // e. matériel prêté non rendu à la date prévue : rappel au bureau
  for (const x of await db.equipment.findMany({ where: { status: "CONFIE", dueBack: { lt: now } }, include: { holder: { select: { name: true } } } }))
    await once(`materiel:${x.id}:${x.dueBack!.toISOString().slice(0, 10)}`, () => notify(admins, { type: "TASK", title: `Matériel à récupérer : ${x.quantity} × ${x.name}`, body: `Chez ${x.holder?.name ?? x.holderName}, retour prévu le ${longDate(x.dueBack!)}`, link: "/gestion/materiel?f=CONFIE" }));
  } catch (e) { console.error("daily étape 9 bis", e); }

  // 10 bis. échéancier de la vie associative : rappel 30 et 7 jours avant, puis le jour même
  try {
  for (const dl of await db.deadline.findMany({ where: { doneAt: null, dueDate: { lte: new Date(+now + 30 * 864e5) } } })) {
    const days = Math.ceil((+dl.dueDate - +now) / 864e5);
    const step = days <= 0 ? "jour" : days <= 7 ? "7" : "30";
    await once(`deadline:${dl.id}:${step}`, () => notify(admins, { type: "SYSTEM", title: days <= 0 ? `Échéance aujourd'hui ou dépassée : ${dl.title}` : `${dl.title} : dans ${days} jour(s), le ${longDate(dl.dueDate)}`, body: dl.notes, link: "/gestion/secretariat" }));
  }
  } catch (e) { console.error("daily étape 10 bis", e); }

  // 10. seuil des recettes lucratives (franchise des impôts commerciaux) : alerte à 80 % puis au dépassement
  try {
  const lr = await lucrativeRevenue(now.getFullYear());
  for (const lvl of [0.8, 1]) if (lr.threshold && lr.ratio >= lvl) await once(`lucratif:${now.getFullYear()}:${lvl}`, () => notify(admins, { type: "SYSTEM", title: `Recettes lucratives ${now.getFullYear()} : ${eur(lr.amount)} (${Math.round(lr.ratio * 100)} % du seuil de ${eur(lr.threshold)})`, body: lvl === 1 ? "Seuil dépassé : l'association devient assujettie à la TVA pour ces activités. Voyez votre expert-comptable." : "Surveillez ces recettes : au-delà du seuil, TVA et facturation électronique s'appliquent.", link: "/gestion/factures" }));
  } catch (e) { console.error("daily étape 10", e); }

  return out;
}
