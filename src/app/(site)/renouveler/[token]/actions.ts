"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { bool, s } from "@/lib/forms";
import { createCheckout, isHelloAssoConfigured } from "@/lib/helloasso";
import { paidOf } from "@/lib/memberships";
import { syncCards } from "@/lib/cards";
import { notify } from "@/lib/notify";

/** Confirmation d'une préinscription / choix du règlement depuis le lien personnel envoyé par e-mail. */
export async function confirmRenewal(token: string, f: FormData) {
  const m = await db.membership.findFirst({ where: { token }, include: { member: true, season: true } });
  if (!m || m.status === "ANNULEE") redirect("/");
  if (bool(f, "decline")) {
    await db.membership.update({ where: { id: m.id }, data: { status: "ANNULEE", notes: [m.notes, "Ne se réinscrit pas (réponse en ligne)"].filter(Boolean).join(" · ") } });
    await db.enrollment.updateMany({ where: { memberId: m.memberId, group: { seasonId: m.seasonId }, status: "ESSAI" }, data: { status: "ARRETE" } });
    await syncCards(m.id);
    redirect(`/renouveler/${token}?ok=non`);
  }
  if (m.status === "PREINSCRIPTION") {
    await db.membership.update({ where: { id: m.id }, data: { status: "EN_ATTENTE", notes: [m.notes, s(f, "payMethod") ? `Règlement prévu : ${s(f, "payMethod")}` : ""].filter(Boolean).join(" · ") || null } });
    await db.enrollment.updateMany({ where: { memberId: m.memberId, group: { seasonId: m.seasonId }, status: "ESSAI" }, data: { status: "ACTIF" } });
    const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
    await notify(admins.map((x) => x.id), { type: "SYSTEM", title: `Réinscription confirmée : ${m.member.firstName} ${m.member.lastName}`, link: `/gestion/adherents/${m.memberId}` });
  }
  if (bool(f, "health")) await db.member.update({ where: { id: m.memberId }, data: { healthDocAt: new Date() } });
  const due = m.total - m.discount - (await paidOf(m.id));
  if (s(f, "pay") === "HELLOASSO" && due > 0 && (await isHelloAssoConfigured()) && m.member.email) {
    let url: string;
    try { url = (await createCheckout({ amount: due, label: `Adhésion ${m.season.label} — ${m.member.firstName} ${m.member.lastName}`, payer: { firstName: m.member.firstName, lastName: m.member.lastName, email: m.member.email }, kind: "membership", id: m.id, backPath: `/renouveler/${token}` })).url; }
    catch { redirect(`/renouveler/${token}?paiement=erreur`); }
    redirect(url);
  }
  revalidatePath(`/renouveler/${token}`);
  redirect(`/renouveler/${token}?ok=1`);
}
