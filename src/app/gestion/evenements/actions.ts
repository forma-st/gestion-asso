"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { bool, dayOk, hmOk, num, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { addPayment } from "@/lib/memberships";
import { notify } from "@/lib/notify";

export type Res = { error?: string; ok?: string } | null;

export async function saveEvent(id: string | null, _: Res, f: FormData): Promise<Res> {
  const me = await requireAdmin();
  const title = s(f, "title", 160), day = s(f, "day"), st = s(f, "start"), endDay = s(f, "endDay") ?? day, en = s(f, "end");
  if (!title || !dayOk(day) || !hmOk(st) || !hmOk(en)) return { error: "Titre, date et horaires obligatoires." };
  const data = { title, description: s(f, "description", 5000), start: fromParis(day!, st!), end: fromParis(dayOk(endDay) ? endDay! : day!, en!), location: s(f, "location", 200), kind: s(f, "kind") === "FORUM" ? "FORUM" : "EVENEMENT", stand: s(f, "stand", 120), offer: s(f, "offer", 200), price: num(f, "price") ?? 0, capacity: num(f, "capacity"), volunteersNeeded: num(f, "volunteersNeeded") ?? 0, publicVisible: bool(f, "publicVisible"), membersVisible: bool(f, "publicVisible") || bool(f, "membersVisible"), openRegistration: bool(f, "openRegistration"), imageUrl: s(f, "imageUrl", 500) };
  if (data.end <= data.start) return { error: "La fin doit suivre le début." };
  const ev = id ? await db.event.update({ where: { id }, data }) : await db.event.create({ data });
  if (!id && bool(f, "announce")) {
    const users = await db.user.findMany({ where: { active: true }, select: { id: true } });
    await notify(users.map((u) => u.id), { type: "EVENT", title: `Nouvel événement : ${title}`, body: data.location, link: `/evenements/${ev.id}` }, me.id);
    const ann = await db.channel.findFirst({ where: { kind: "ANNONCES" } });
    if (ann) await db.message.create({ data: { channelId: ann.id, userId: me.id, body: `🎉 ${title}\n${data.description ?? ""}\nInscriptions dans votre espace.` } });
  }
  revalidatePath("/gestion/evenements");
  if (!id) redirect(`/gestion/evenements/${ev.id}`);
  return { ok: "Enregistré." };
}

export async function deleteEvent(id: string) {
  await requireAdmin();
  await db.event.delete({ where: { id } });
  revalidatePath("/gestion/evenements");
  redirect("/gestion/evenements");
}

/** Inscription saisie par le bureau (participant, bénévole, don sur place). */
export async function addRegistration(eventId: string, _: Res, f: FormData): Promise<Res> {
  await requireStaff();
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const memberId = s(f, "memberId");
  const m = memberId ? await db.member.findUnique({ where: { id: memberId } }) : null;
  const name = m ? `${m.firstName} ${m.lastName}` : s(f, "name", 120);
  if (!name) return { error: "Nom requis." };
  const seats = Math.max(1, num(f, "seats") ?? 1);
  const amount = num(f, "amount") ?? ev.price * seats;
  const reg = await db.eventRegistration.create({ data: { eventId, memberId: m?.id ?? null, name, email: m?.email ?? s(f, "email", 160), phone: m?.phone ?? s(f, "phone", 30), seats, volunteer: bool(f, "volunteer"), amount, note: s(f, "note", 500) } });
  const method = s(f, "method");
  if (method && amount > 0) await addPayment({ registrationId: reg.id, memberId: m?.id, label: ev.title, amount, method, reference: s(f, "reference", 80), paidAt: new Date() });
  revalidatePath(`/gestion/evenements/${eventId}`);
  return { ok: "Inscription ajoutée." };
}

export async function payRegistration(regId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const r = await db.eventRegistration.findUniqueOrThrow({ where: { id: regId }, include: { event: true } });
  const amount = num(f, "amount") ?? r.amount;
  const method = s(f, "method") ?? "ESPECES";
  await addPayment({ registrationId: r.id, memberId: r.memberId, label: r.event.title, amount, method, reference: s(f, "reference", 80), paidAt: new Date() });
  revalidatePath(`/gestion/evenements/${r.eventId}`);
  return { ok: "Paiement enregistré." };
}

export async function deleteRegistration(id: string) {
  await requireAdmin();
  const r = await db.eventRegistration.delete({ where: { id } });
  revalidatePath(`/gestion/evenements/${r.eventId}`);
}

/** Recette globale (buvette, tombola, urne de dons Téléthon) saisie en une ligne. */
export async function addEventIncome(eventId: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const amount = num(f, "amount");
  if (!amount) return { error: "Montant requis." };
  const label = `${ev.title} — ${s(f, "label", 120) ?? "recette"}`;
  await db.entry.create({ data: { date: new Date(), label, amount: bool(f, "expense") ? -Math.abs(amount) : Math.abs(amount), category: bool(f, "expense") ? "6238" : "7088", account: s(f, "method") === "ESPECES" ? "CAISSE" : "BANQUE", method: s(f, "method"), reference: `EVT:${eventId}` } });
  revalidatePath(`/gestion/evenements/${eventId}`);
  return { ok: "Écriture ajoutée à la comptabilité." };
}
