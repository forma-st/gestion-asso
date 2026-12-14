"use server";
import { FORUM_NOTE } from "@/lib/forum";
import { randomBytes } from "crypto";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { bool, dayOk, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { getAsso } from "@/lib/association";
import { linesFor } from "@/lib/memberships";
import { createCheckout, isHelloAssoConfigured } from "@/lib/helloasso";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";
import { notify } from "@/lib/notify";
import { sendMail } from "@/lib/mail";
import { baseUrl } from "@/lib/urls";
import { syncGroupChannel } from "@/lib/channels";

export type Res = { error?: string } | null;

/** Adhésion en ligne depuis le site : fiche, adhésion, inscription aux cours, puis paiement HelloAsso ou sur place. */
export async function joinOnline(_: Res, f: FormData): Promise<Res> {
  const { ip } = await requestInfo();
  const rl = await rateLimit(`join:${ip}`, 8, 3600_000);
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  if (s(f, "website")) return { error: "Erreur." }; // pot de miel anti-robots
  const season = await db.season.findFirst({ where: { id: s(f, "seasonId") ?? "", OR: [{ openOnline: true }, { preOpen: true }] } });
  if (!season) return { error: "Les adhésions en ligne sont fermées pour le moment." };
  const firstName = s(f, "firstName", 80), lastName = s(f, "lastName", 80)?.toUpperCase(), email = s(f, "email", 160)?.toLowerCase();
  if (!firstName || !lastName || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Prénom, nom et e-mail valides requis." };
  if (!bool(f, "rgpd") || !bool(f, "charter")) return { error: "Merci d'accepter le règlement et le traitement de vos données." };
  const formulaIds = f.getAll("formula").map(String);
  const { lines, total } = await linesFor(season.id, formulaIds);
  if (!lines.length) return { error: "Choisissez au moins une formule." };
  const birth = s(f, "birthDate");
  const data = { firstName, lastName, email, phone: s(f, "phone", 30), birthDate: dayOk(birth) ? fromParis(birth!) : null, gender: s(f, "gender", 4), address: s(f, "address", 200), postalCode: s(f, "postalCode", 10), city: s(f, "city", 80), emergencyName: s(f, "emergencyName", 120), emergencyPhone: s(f, "emergencyPhone", 30), guardianName: s(f, "guardianName", 120), guardianPhone: s(f, "guardianPhone", 30), imageConsent: bool(f, "imageConsent"), rgpdConsentAt: new Date() };
  // réadhésion : on retrouve la fiche existante (même e-mail et même prénom)
  const ex = await db.member.findFirst({ where: { email, firstName: { equals: firstName, mode: "insensitive" } } });
  if (ex && await db.membership.findFirst({ where: { memberId: ex.id, seasonId: season.id, status: { in: ["EN_ATTENTE", "VALIDEE"] } } })) return { error: "Une adhésion est déjà enregistrée pour cette saison. Connectez-vous à votre espace ou contactez l'association." };
  const healthNote = `Attestation questionnaire de santé déclarée en ligne le ${new Date().toLocaleDateString("fr-FR")}`;
  // Formulaire public, sans connexion : une fiche existante n'est jamais réécrite. On ne complète que les champs vides ;
  // les autres changements proposés sont notés pour le bureau, qui les valide.
  let member;
  if (ex) {
    const fill: Record<string, unknown> = { archived: false };
    const diff: string[] = [];
    for (const [k, v] of Object.entries(data)) {
      if (v == null || v === "" || k === "rgpdConsentAt" || k === "imageConsent") continue;
      const cur = (ex as Record<string, unknown>)[k];
      if (cur == null || cur === "") fill[k] = v;
      else if (String(cur instanceof Date ? cur.toISOString().slice(0, 10) : cur) !== String(v instanceof Date ? v.toISOString().slice(0, 10) : v)) diff.push(`${k} : ${v instanceof Date ? v.toISOString().slice(0, 10) : v}`);
    }
    if (!ex.rgpdConsentAt) fill.rgpdConsentAt = new Date();
    if (bool(f, "health") && !ex.healthDocAt) { fill.healthDocAt = new Date(); diff.push(healthNote); }
    else if (bool(f, "health")) diff.push(healthNote);
    if (diff.length) fill.notes = [ex.notes, `Modifications proposées par le formulaire en ligne (à vérifier) :\n${diff.join("\n")}`].filter(Boolean).join("\n");
    member = await db.member.update({ where: { id: ex.id }, data: fill });
  } else {
    member = await db.member.create({ data: { ...data, ...(bool(f, "health") ? { healthDocAt: new Date(), notes: healthNote } : {}) } });
  }
  await db.membership.deleteMany({ where: { memberId: member.id, seasonId: season.id, status: "PREINSCRIPTION" } });
  const token = randomBytes(18).toString("base64url");
  const pay = s(f, "pay") ?? "SUR_PLACE";
  const m = await db.membership.create({ data: { memberId: member.id, seasonId: season.id, lines: JSON.stringify(lines), total, status: "EN_ATTENTE", source: "SITE", token, notes: pay === "SUR_PLACE" ? `Règlement prévu : ${s(f, "payMethod") ?? "sur place"}${bool(f, "passSport") ? " · Pass'Sport" : ""}` : null } });
  if (s(f, "origine") === "forum") await db.membership.update({ where: { id: m.id }, data: { notes: [m.notes, FORUM_NOTE].filter(Boolean).join(" · ") } });
  const waitlisted: string[] = [];
  for (const gid of f.getAll("group").map(String)) {
    const g = await db.group.findFirst({ where: { id: gid, seasonId: season.id, active: true }, include: { _count: { select: { enrollments: { where: { status: "ACTIF" } } } } } });
    if (!g) continue;
    const full = g.capacity != null && g._count.enrollments >= g.capacity;
    if (full) waitlisted.push(g.name);
    await db.enrollment.upsert({ where: { memberId_groupId: { memberId: member.id, groupId: g.id } }, update: { status: full ? "ATTENTE" : "ACTIF" }, create: { memberId: member.id, groupId: g.id, status: full ? "ATTENTE" : "ACTIF" } });
    await syncGroupChannel(g.id);
  }
  const a = await getAsso();
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify(admins.map((x) => x.id), { type: "SYSTEM", title: `Nouvelle adhésion en ligne : ${firstName} ${lastName}`, body: `${total.toFixed(2)} € · ${pay === "HELLOASSO" ? "paiement en ligne" : s(f, "payMethod") ?? "sur place"}`, link: `/gestion/adherents/${member.id}` });
  await sendMail({ to: email, subject: `${a.name} : votre adhésion ${season.label}`, text: `Bonjour ${firstName},\n\nMerci pour votre adhésion à ${a.name} pour la saison ${season.label} !\n\nRécapitulatif :\n${lines.map((l) => `- ${l.label} : ${l.price.toFixed(2)} €`).join("\n")}\nTotal : ${total.toFixed(2)} €${waitlisted.length ? `\n\nCours complet(s), vous êtes en liste d'attente : ${waitlisted.join(", ")}.` : ""}\n\nSuivi de votre adhésion et paiement : ${baseUrl()}/renouveler/${token}\n\nÀ très bientôt !\n${a.name}` });
  if (pay === "HELLOASSO" && (await isHelloAssoConfigured())) {
    let url: string;
    try { url = (await createCheckout({ amount: total, label: `Adhésion ${season.label} — ${firstName} ${lastName}`, payer: { firstName, lastName, email }, kind: "membership", id: m.id, backPath: `/renouveler/${token}` })).url; }
    catch (e) { console.error(e); redirect(`/renouveler/${token}?paiement=erreur`); }
    redirect(url);
  }
  redirect(`/adhesion/merci?t=${token}`);
}
