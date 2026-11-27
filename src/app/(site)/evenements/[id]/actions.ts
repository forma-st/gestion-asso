"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { bool, num, s } from "@/lib/forms";
import { currentUser } from "@/lib/auth";
import { createCheckout, isHelloAssoConfigured } from "@/lib/helloasso";
import { rateLimit, requestInfo, tooMany } from "@/lib/security";
import { notify } from "@/lib/notify";

export type Res = { error?: string } | null;

/** Inscription publique à un événement (participant ou bénévole), avec paiement HelloAsso si payant. */
export async function registerEvent(eventId: string, _: Res, f: FormData): Promise<Res> {
  const { ip } = await requestInfo();
  const rl = await rateLimit(`evt:${ip}`, 10, 3600_000);
  if (!rl.ok) return { error: tooMany(rl.retryAfter) };
  if (s(f, "website")) return { error: "Erreur." };
  const ev = await db.event.findUnique({ where: { id: eventId }, include: { registrations: { select: { seats: true, volunteer: true } } } });
  if (!ev || !ev.openRegistration || ev.end < new Date()) return { error: "Les inscriptions sont closes." };
  const u = await currentUser();
  const member = u?.memberId ? await db.member.findUnique({ where: { id: u.memberId } }) : null;
  const name = member ? `${member.firstName} ${member.lastName}` : s(f, "name", 120);
  const email = member?.email ?? s(f, "email", 160)?.toLowerCase();
  if (!name || !email) return { error: "Nom et e-mail requis." };
  const volunteer = bool(f, "volunteer");
  const seats = volunteer ? 1 : Math.max(1, Math.min(10, num(f, "seats") ?? 1));
  const taken = ev.registrations.filter((r) => !r.volunteer).reduce((a, r) => a + r.seats, 0);
  if (!volunteer && ev.capacity != null && taken + seats > ev.capacity) return { error: `Plus que ${Math.max(0, ev.capacity - taken)} place(s) disponible(s).` };
  const amount = volunteer ? 0 : ev.price * seats;
  const r = await db.eventRegistration.create({ data: { eventId, memberId: member?.id ?? null, name, email, phone: member?.phone ?? s(f, "phone", 30), seats, volunteer, amount, note: s(f, "note", 500) } });
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify(admins.map((x) => x.id), { type: "EVENT", title: `${volunteer ? "Bénévole" : "Inscription"} : ${ev.title}`, body: `${name}${seats > 1 ? ` × ${seats}` : ""}`, link: `/gestion/evenements/${eventId}` });
  if (amount > 0 && s(f, "pay") === "HELLOASSO" && (await isHelloAssoConfigured())) {
    const [firstName, ...rest] = name.split(" ");
    let url: string;
    try { url = (await createCheckout({ amount, label: `${ev.title}${seats > 1 ? ` × ${seats}` : ""}`, payer: { firstName, lastName: rest.join(" ") || firstName, email }, kind: "registration", id: r.id, backPath: `/evenements/${eventId}` })).url; }
    catch { redirect(`/evenements/${eventId}?ok=1&paiement=erreur`); }
    redirect(url);
  }
  redirect(`/evenements/${eventId}?ok=${volunteer ? "benevole" : "1"}`);
}
