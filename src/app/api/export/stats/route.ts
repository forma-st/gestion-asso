import { currentUser } from "@/lib/auth";
import { seasonStats } from "@/lib/stats";

/** Statistiques de la saison en CSV (rapport d'activité, dossiers de subvention). */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const id = new URL(req.url).searchParams.get("s");
  if (!id) return new Response("Saison ?", { status: 400 });
  const st = await seasonStats(id);
  const rows: (string | number)[][] = [["Saison", st.season.label], ["Adhérents", st.total], ["Nouveaux", st.newcomers], ["Réinscrits", st.renewed], ["Mineurs", st.minors], ["Heures de bénévolat", st.volunteerHours], [], ["Âge", "Effectif"], ...st.ages.map((a) => [a.label, a.n]), ["Non renseigné", st.unknownAge], [], ["Sexe", "Effectif"], ...st.gender.map((g) => [g.label, g.n]), [], ["Commune", "Effectif"], ...st.cities, [], ["Cours", "Inscrits", "Capacité", "Séances tenues", "Présents en moyenne"], ...st.attendance.map((g) => [g.name, g.enrolled, g.capacity ?? "", g.held, g.avg.toFixed(1).replace(".", ",")])];
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return new Response("﻿" + rows.map((r) => r.map(esc).join(";")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="statistiques-${st.season.label}.csv"` } });
}
