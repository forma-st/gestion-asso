"use server";
import { db } from "@/lib/db";
import { requestInfo, rateLimit, tooMany } from "@/lib/security";
import { s } from "@/lib/forms";
import { notify } from "@/lib/notify";
import { type Assess, ORIGINS, QAAP, keyReady, sdb, seal } from "@/lib/sante";
import { byCode, readValues } from "@/lib/questionnaires";

export type Res = { error?: string; ok?: string } | null;
const staff = async () => (await db.user.findMany({ where: { santeAccess: true }, select: { id: true } })).map((u) => u.id);

/** Premier contact depuis le site : coordonnées et message, sans donnée de santé détaillée. */
export async function sendInquiry(_: Res, f: FormData): Promise<Res> {
  if (s(f, "website")) return { error: "Erreur." };
  const lim = await rateLimit(`apa:${(await requestInfo()).ip}`, 5, 3600e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const firstName = s(f, "firstName", 80), lastName = s(f, "lastName", 80), phone = s(f, "phone", 30), email = s(f, "email", 120);
  if (!firstName || !lastName || !(phone || email)) return { error: "Indiquez votre nom et un moyen de vous joindre." };
  if (f.get("agree") !== "on") return { error: "Cochez la case d'accord pour que nous puissions vous recontacter." };
  if (!keyReady()) return { error: "Demande momentanément indisponible : contactez-nous par téléphone." };
  const origin = s(f, "origin");
  await sdb.inquiry.create({ data: { enc: seal({ firstName, lastName, phone, email, city: s(f, "city", 80), origin: origin && ORIGINS[origin] ? origin : undefined, message: s(f, "message", 1500) }) } });
  await notify(await staff(), { type: "SYSTEM", title: "Sport santé : nouvelle demande", body: "Une personne demande un premier rendez-vous.", link: "/gestion/sport-sante" });
  return { ok: "Merci. Nous vous rappelons sous quelques jours pour fixer le bilan." };
}

/** Questionnaire préalable : la personne écrit, elle ne lit rien de son dossier. */
export async function sendPrealable(token: string, _: Res, f: FormData): Promise<Res> {
  const lim = await rateLimit(`apa-q:${(await requestInfo()).ip}`, 10, 3600e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const b = await sdb.beneficiary.findUnique({ where: { formToken: token }, select: { id: true } });
  if (!b) return { error: "Ce lien n'est plus valable. Demandez-en un nouveau à votre encadrant(e)." };
  if (QAAP.some((_, i) => !f.get(`q${i}`))) return { error: "Répondez aux 7 questions de santé." };
  const num = (k: string) => { const v = Number(s(f, k)); return Number.isFinite(v) && s(f, k) ? v : undefined; };
  const a: Assess = { qaap: QAAP.map((_, i) => f.get(`q${i}`) === "oui"), vigorous: num("vigorous"), moderate: num("moderate"), stage: s(f, "stage", 120) ?? undefined, pain: num("pain"), tests: {},
    comment: [s(f, "goals", 1000) && `Ce que j'aimerais : ${s(f, "goals", 1000)}`, s(f, "worries", 1000) && `Ce qui m'inquiète : ${s(f, "worries", 1000)}`].filter(Boolean).join("\n") || undefined };
  await sdb.assessment.create({ data: { beneficiaryId: b.id, kind: "PREALABLE", date: new Date(), enc: seal(a) } });
  await sdb.beneficiary.update({ where: { id: b.id }, data: { formToken: null } }); // lien à usage unique
  await notify(await staff(), { type: "QUESTIONNAIRE", title: "Sport santé : questionnaire préalable reçu", link: `/gestion/sport-sante/${b.id}` });
  return { ok: "Merci, vos réponses sont transmises à votre encadrant(e). Vous pouvez fermer cette page." };
}

/** Questionnaire validé envoyé par lien : la personne répond, le score est calculé, le lien s'éteint. */
export async function sendAnswer(token: string, _: Res, f: FormData): Promise<Res> {
  const lim = await rateLimit(`apa-a:${(await requestInfo()).ip}`, 20, 3600e3);
  if (!lim.ok) return { error: tooMany(lim.retryAfter) };
  const a = await sdb.answer.findUnique({ where: { token }, select: { id: true, code: true, beneficiaryId: true } });
  const q = a && byCode(a.code);
  if (!a || !q) return { error: "Ce lien n'est plus valable. Demandez-en un nouveau à votre encadrant(e)." };
  const { values, missing } = readValues(q, f);
  if (missing) return { error: `Il reste ${missing} question${missing > 1 ? "s" : ""} sans réponse.` };
  await sdb.answer.update({ where: { id: a.id }, data: { token: null, filledAt: new Date(), enc: seal({ values, ...q.score(values), by: "personne" }) } });
  await notify(await staff(), { type: "QUESTIONNAIRE", title: `Sport santé : ${q.title} rempli`, link: `/gestion/sport-sante/${a.beneficiaryId}#questionnaires` });
  return { ok: "Merci, vos réponses sont transmises à votre encadrant(e). Vous pouvez fermer cette page." };
}
