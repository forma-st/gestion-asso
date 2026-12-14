import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { date } from "@/lib/format";

/** Export CSV (Excel) du fichier des adhérents de la saison. */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const f = new URL(req.url).searchParams.get("f") ?? "saison";
  const season = await currentSeason();
  const members = await db.member.findMany({
    where: { archived: f === "archives", clientId: f === "participants" ? { not: null } : null, ...(f === "saison" && season ? { memberships: { some: { seasonId: season.id, status: { not: "ANNULEE" } } } } : {}) },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: { memberships: { where: { seasonId: season?.id }, select: { status: true, total: true, discount: true } }, enrollments: { where: { group: { seasonId: season?.id }, status: "ACTIF" }, include: { group: { select: { name: true } } } } },
  });
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["Nom", "Prénom", "E-mail", "Téléphone", "Naissance", "Adresse", "CP", "Ville", "Cours", "Adhésion", "Montant", "Certificat", "Droit image", "Urgence", "Tél. urgence"];
  const rows = members.map((m) => [m.lastName, m.firstName, m.email, m.phone, m.birthDate ? date(m.birthDate) : "", m.address, m.postalCode, m.city, m.enrollments.map((e) => e.group.name).join(", "), m.memberships[0]?.status ?? "", m.memberships[0] ? (m.memberships[0].total - m.memberships[0].discount).toFixed(2).replace(".", ",") : "", m.healthDocAt ? date(m.healthDocAt) : "", m.imageConsent ? "oui" : "non", m.emergencyName, m.emergencyPhone]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="adherents-${season?.label ?? "tous"}.csv"` } });
}
