"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { type Assess, type Level, type Log, type Person, KINDS, ORIGINS, PATHOLOGIES, QAAP, STATUSES, TESTS, logAccess, requireSante, sdb, seal, unseal } from "@/lib/sante";

export type Res = { error?: string; ok?: string } | null;
const base = "/gestion/sport-sante";
const done = (id?: string) => { revalidatePath(base); if (id) revalidatePath(`${base}/${id}`); };
const token = () => randomBytes(18).toString("base64url");
const lvl = (f: FormData, k: string) => Math.min(3, Math.max(0, Number(f.get(k)) || 0)) as Level;

/** Le bureau ouvre ou ferme l'accès aux données de santé, encadrant par encadrant. */
export async function setAccess(userId: string, on: boolean) {
  const a = await requireAdmin();
  await db.user.update({ where: { id: userId }, data: { santeAccess: on } });
  await logAccess(a.id, null, `${on ? "ouverture" : "fermeture"} d'accès pour ${userId}`);
  done();
}

function readPerson(f: FormData, prev?: Person): Person {
  return {
    firstName: s(f, "firstName", 80) ?? prev?.firstName ?? "", lastName: s(f, "lastName", 80) ?? prev?.lastName ?? "",
    birthDate: dayOk(s(f, "birthDate")) ? s(f, "birthDate")! : undefined, sex: s(f, "sex") === "H" ? "H" : s(f, "sex") === "F" ? "F" : undefined,
    phone: s(f, "phone", 30) ?? undefined, email: s(f, "email", 120) ?? undefined, city: s(f, "city", 80) ?? undefined,
    origin: ORIGINS[s(f, "origin") ?? ""] ? s(f, "origin")! : prev?.origin,
    prescriber: s(f, "prescriber", 120) ?? undefined, prescriberContact: s(f, "prescriberContact", 200) ?? undefined,
    prescriptionDate: dayOk(s(f, "prescriptionDate")) ? s(f, "prescriptionDate")! : undefined, prescriptionMonths: num(f, "prescriptionMonths") ?? undefined,
    pathologies: f.getAll("pathologies").map(String).filter((k) => PATHOLOGIES[k]),
    conditions: s(f, "conditions", 2000) ?? undefined, treatments: s(f, "treatments", 2000) ?? undefined, contraindications: s(f, "contraindications", 2000) ?? undefined,
    limits: { loco: lvl(f, "loco"), cere: lvl(f, "cere"), senso: lvl(f, "senso") },
    goals: s(f, "goals", 2000) ?? undefined, notes: s(f, "notes", 4000) ?? undefined,
    consentData: f.get("consentData") === "on", consentReport: f.get("consentReport") === "on", consentBy: s(f, "consentBy", 120) ?? prev?.consentBy,
  };
}

export async function createBeneficiary(_: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const p = readPerson(f);
  if (!p.firstName || !p.lastName) return { error: "Prénom et nom requis." };
  let id: string;
  try {
    const b = await sdb.beneficiary.create({ data: { enc: seal(p), memberId: s(f, "memberId"), status: "CONTACT", formToken: token(), consentAt: p.consentData ? new Date() : null } });
    id = b.id;
    await logAccess(u.id, id, "création");
  } catch (e) { return { error: (e as Error).message }; }
  done();
  redirect(`${base}/${id}`);
}

export async function updatePerson(id: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const b = await sdb.beneficiary.findUniqueOrThrow({ where: { id } });
  const prev = unseal<Person>(b.enc), p = readPerson(f, prev);
  if (!p.firstName || !p.lastName) return { error: "Prénom et nom requis." };
  const st = s(f, "status") ?? b.status, start = s(f, "startAt");
  await sdb.beneficiary.update({ where: { id }, data: {
    enc: seal(p), status: STATUSES[st] ? st : b.status, memberId: s(f, "memberId"),
    startAt: dayOk(start) ? fromParis(start!, "12:00") : null,
    consentAt: p.consentData ? (b.consentAt ?? new Date()) : null,
  } });
  await logAccess(u.id, id, "modification du dossier");
  done(id);
  return { ok: "Dossier enregistré." };
}

/** Bilan : questionnaires (Q-AAP+, activité, motivation, douleur) et tests physiques. */
export async function addAssessment(id: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const kind = s(f, "kind") ?? "INITIAL", day = s(f, "date");
  if (!KINDS[kind] || !dayOk(day)) return { error: "Type et date du bilan requis." };
  const tests: Record<string, number | null> = {}, feel: Record<string, string> = {};
  for (const t of TESTS) { tests[t.k] = num(f, `t_${t.k}`); const fe = s(f, `f_${t.k}`, 40); if (fe) feel[t.k] = fe; }
  const answered = QAAP.some((_, i) => f.get(`q${i}`) != null);
  const a: Assess = {
    qaap: answered ? QAAP.map((_, i) => f.get(`q${i}`) === "oui") : undefined,
    vigorous: num(f, "vigorous") ?? undefined, moderate: num(f, "moderate") ?? undefined, ricci: num(f, "ricci") ?? undefined,
    stage: s(f, "stage", 120) ?? undefined, pain: num(f, "pain") ?? undefined,
    height: num(f, "height") ?? undefined, weight: num(f, "weight") ?? undefined, waist: num(f, "waist") ?? undefined, hrRest: num(f, "hrRest") ?? undefined, spo2: num(f, "spo2") ?? undefined,
    tests, feel, comment: s(f, "comment", 3000) ?? undefined,
  };
  await sdb.assessment.create({ data: { beneficiaryId: id, kind, date: fromParis(day!, "12:00"), enc: seal(a) } });
  const b = await sdb.beneficiary.findUniqueOrThrow({ where: { id }, select: { status: true, startAt: true } });
  if (kind === "INITIAL" && ["CONTACT", "BILAN"].includes(b.status)) await sdb.beneficiary.update({ where: { id }, data: { status: "EN_COURS", startAt: b.startAt ?? fromParis(day!, "12:00") } });
  if (kind === "FINAL" && b.status === "EN_COURS") await sdb.beneficiary.update({ where: { id }, data: { status: "TERMINE" } });
  await logAccess(u.id, id, `bilan ${KINDS[kind]}`);
  done(id);
  return { ok: `${KINDS[kind]} enregistré.` };
}

export async function deleteAssessment(id: string, aid: string) {
  const u = await requireSante();
  await sdb.assessment.deleteMany({ where: { id: aid, beneficiaryId: id } });
  await logAccess(u.id, id, "suppression d'un bilan");
  done(id);
}

const readLog = (f: FormData, p = ""): Log => ({
  borg: num(f, `${p}borg`) ?? undefined, pain: num(f, `${p}pain`) ?? undefined, tolerance: s(f, `${p}tolerance`, 20) ?? undefined,
  incident: s(f, `${p}incident`, 1000) ?? undefined, note: s(f, `${p}note`, 1000) ?? undefined,
});

export async function addLog(id: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const day = s(f, "date");
  if (!dayOk(day)) return { error: "Date requise." };
  await sdb.sessionLog.create({ data: { beneficiaryId: id, date: fromParis(day!, "12:00"), present: f.get("present") !== "non", enc: seal(readLog(f)) } });
  await logAccess(u.id, id, "suivi de séance");
  done(id);
  return { ok: "Séance notée." };
}

/** Séance collective : présence et ressenti de chaque personne en programme, en une fois. */
export async function addLogs(_: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const day = s(f, "date");
  if (!dayOk(day)) return { error: "Date requise." };
  const ids = f.getAll("ids").map(String);
  const valid = new Set((await sdb.beneficiary.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((b) => b.id));
  const rows = ids.filter((id) => valid.has(id) && s(f, `${id}_present`)).map((id) => ({ beneficiaryId: id, date: fromParis(day!, "12:00"), present: s(f, `${id}_present`) === "oui", enc: seal(readLog(f, `${id}_`)) }));
  if (rows.length) await sdb.sessionLog.createMany({ data: rows });
  await Promise.all(rows.map((r) => logAccess(u.id, r.beneficiaryId, "suivi de séance (collectif)")));
  const n = rows.length;
  done();
  return n ? { ok: `${n} suivi(s) enregistré(s).` } : { error: "Indiquez au moins une présence ou une absence." };
}

export async function deleteLog(id: string, lid: string) {
  const u = await requireSante();
  await sdb.sessionLog.deleteMany({ where: { id: lid, beneficiaryId: id } });
  await logAccess(u.id, id, "suppression d'un suivi");
  done(id);
}

/** Droit à l'effacement : supprime le dossier, ses bilans et son suivi. */
export async function deleteBeneficiary(id: string) {
  const u = await requireSante();
  await sdb.beneficiary.delete({ where: { id } });
  await logAccess(u.id, id, "effacement du dossier");
  done();
  redirect(base);
}

export async function newFormLink(id: string) {
  const u = await requireSante();
  await sdb.beneficiary.update({ where: { id }, data: { formToken: token() } });
  await logAccess(u.id, id, "nouveau lien de questionnaire");
  done(id);
}

/** Demande reçue par le site : traitée, ou transformée en dossier. */
export async function handleInquiry(iid: string, open: boolean) {
  const u = await requireSante();
  const q = await sdb.inquiry.update({ where: { id: iid }, data: { handled: true } });
  if (!open) { done(); return; }
  const d = unseal<{ firstName: string; lastName: string; phone?: string; email?: string; city?: string; origin?: string; message?: string }>(q.enc);
  const p: Person = { firstName: d.firstName, lastName: d.lastName, phone: d.phone, email: d.email, city: d.city, origin: d.origin, pathologies: [], limits: { loco: 0, cere: 0, senso: 0 }, notes: d.message ? `Message reçu : ${d.message}` : undefined };
  const b = await sdb.beneficiary.create({ data: { enc: seal(p), status: "BILAN", formToken: token() } });
  await logAccess(u.id, b.id, "création depuis une demande du site");
  done();
  redirect(`${base}/${b.id}`);
}

/** Onglet « Sport santé » sur le site de l'association. */
export async function setSiteTab(on: boolean) {
  await requireAdmin();
  await db.setting.upsert({ where: { key: "site:sportSante" }, update: { value: on ? "1" : "0" }, create: { key: "site:sportSante", value: on ? "1" : "0" } });
  revalidatePath("/", "layout");
}
