import { db } from "./db";
import { notify } from "./notify";
import { generateSessions } from "./sessions";
import { longDate, time } from "./format";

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
  // 1. séances : la saison reste toujours remplie (nouveaux cours, fermetures ajoutées)
  const groups = await db.group.findMany({ where: { active: true, season: { end: { gte: now } } }, select: { id: true } });
  out.sessions = 0;
  for (const g of groups) out.sessions += await generateSessions(g.id);

  // 2. veille de cours : « Vous venez demain ? » à ceux qui n'ont pas répondu
  const tomorrow = await db.session.findMany({ where: { status: "PREVUE", start: { gte: new Date(+now + 12 * 3600e3), lte: new Date(+now + 36 * 3600e3) }, groupId: { not: null } }, include: { group: { include: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } }, include: { member: { include: { user: { select: { id: true } } } } } } } }, rsvps: { select: { memberId: true } } } });
  out.rappels = 0;
  for (const s of tomorrow) {
    const ids = s.group!.enrollments.filter((e) => !s.rsvps.some((r) => r.memberId === e.memberId)).map((e) => e.member.user?.id);
    await once(`rsvp:${s.id}`, () => notify(ids, { type: "EVENT", title: `${s.group!.name} : vous venez ${longDate(s.start)} à ${time(s.start)} ?`, body: "Répondez en un geste : je viens / absent(e).", link: "/espace" }));
    out.rappels += ids.filter(Boolean).length;
  }

  // 3. échéances administratives (60 et 15 jours avant) pour le bureau
  const admins = (await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);
  for (const days of [60, 15]) {
    const lim = new Date(+now + days * 864e5);
    for (const a of await db.agreement.findMany({ where: { endDate: { gte: now, lte: lim } }, include: { facility: true } }))
      await once(`ag:${a.id}:${days}`, () => notify(admins, { type: "SYSTEM", title: `Convention « ${a.facility.name} » : fin le ${longDate(a.endDate!)}`, body: "Pensez à demander son renouvellement à la mairie.", link: `/gestion/installations/${a.facilityId}` }));
    for (const d of await db.document.findMany({ where: { expiresAt: { gte: now, lte: lim }, category: { not: "CONVENTION" } } }))
      await once(`doc:${d.id}:${days}`, () => notify(admins, { type: "SYSTEM", title: `${d.title} : échéance le ${longDate(d.expiresAt!)}`, link: "/gestion/documents" }));
  }
  // 4. chèques dont la date d'encaissement est arrivée
  const cheques = await db.payment.count({ where: { method: "CHEQUE", paidAt: null, dueDate: { lte: now } } });
  if (cheques) await once(`cheques:${now.toISOString().slice(0, 10)}`, () => notify(admins, { type: "SYSTEM", title: `${cheques} chèque(s) à encaisser`, link: "/gestion/paiements" }));
  // 5. RGPD : fiches sans adhésion depuis 3 ans signalées pour suppression (une fois par an)
  const old = await db.member.count({ where: { createdAt: { lt: new Date(+now - 3 * 365 * 864e5) }, memberships: { none: { createdAt: { gte: new Date(+now - 3 * 365 * 864e5) } } } } });
  if (old) await once(`rgpd:${now.getFullYear()}`, () => notify(admins, { type: "SYSTEM", title: `RGPD : ${old} fiche(s) d'anciens adhérents de plus de 3 ans`, body: "Durée de conservation conseillée dépassée : archivez ou effacez-les.", link: "/gestion/adherents?f=anciens" }));
  return out;
}
