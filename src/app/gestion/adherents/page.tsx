import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { currentSeason, getAsso } from "@/lib/association";
import { ageAt, date, MEMBERSHIP_STATUSES } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { importMembers } from "./actions";

export const metadata = { title: "Adhérents" };

export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; f?: string; g?: string }> }) {
  const me = await requireStaff();
  const { q = "", f = "saison", g = "" } = await searchParams;
  const season = await currentSeason();
  // participants des cours facturés à un client : onglet à part, jamais mêlés aux adhérents
  const where: Prisma.MemberWhereInput = { archived: f === "archives", clientId: f === "participants" ? { not: null } : null };
  if (q) where.OR = [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }, { tags: { contains: q, mode: "insensitive" } }];
  if (f === "saison" && season) where.memberships = { some: { seasonId: season.id, status: { not: "ANNULEE" } } };
  if (f === "anciens" && season) where.memberships = { none: { seasonId: season.id, status: { not: "ANNULEE" } } };
  // même règle de validité que la fiche et les relances (réglage « validité du document de santé »)
  const a = await getAsso();
  const limit = new Date(Date.now() - (a.healthRule === "CERTIFICAT" ? 1 : Number(a.healthYears) || 3) * 365 * 864e5);
  if (f === "sante") { where.memberships = { some: { seasonId: season?.id, status: "VALIDEE" } }; where.AND = [{ OR: [{ healthDocAt: null }, { healthDocAt: { lt: limit } }] }]; }
  if (g) where.enrollments = { some: { groupId: g, status: { in: ["ACTIF", "ESSAI"] } } };
  // un intervenant ne voit que les adhérents de ses cours
  if (me.role === "INTERVENANT") where.enrollments = { some: { group: { intervenantId: me.id }, ...(g ? { groupId: g } : {}) } };
  const [members, groups] = await Promise.all([
    db.member.findMany({ where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], take: 500, include: { client: { select: { name: true } }, memberships: { where: { seasonId: season?.id }, select: { status: true } }, enrollments: { where: { status: { in: ["ACTIF", "ESSAI", "ATTENTE"] }, group: { seasonId: season?.id } }, include: { group: { select: { name: true, color: true } } } }, user: { select: { passwordHash: true } } } }),
    db.group.findMany({ where: { seasonId: season?.id, active: true, ...(me.role === "INTERVENANT" ? { intervenantId: me.id } : {}) }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] }),
  ]);
  const list = members;
  const tab = (k: string, l: string) => <Link href={`?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full px-3 py-1 text-sm ${f === k ? "bg-brand-600 text-[#fff]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</Link>;
  const mails = list.map((m) => m.email).filter(Boolean).join(",");
  return (
    <div className="max-w-6xl">
      <PageHeader title="Adhérents" subtitle={`${list.length} fiche(s)${season ? `, saison ${season.label}` : ""}`} actions={isAdmin(me) && <>
        <a href={`/api/export/adherents?f=${f}`} className="btn-secondary">Export CSV</a>
        <Link href="/gestion/adherents/nouveau" className="btn-primary">+ Nouvel adhérent</Link>
      </>} />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="f" value={f} />
        <input name="q" type="search" aria-label="Rechercher un adhérent" defaultValue={q} placeholder="Rechercher nom, e-mail, ville, étiquette…" className="input max-w-xs" />
        <select name="g" aria-label="Filtrer par cours" defaultValue={g} className="input max-w-xs"><option value="">Tous les cours</option>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <button className="btn-secondary">Filtrer</button>
      </form>
      <div className="mb-4 flex flex-wrap gap-2">{tab("saison", "Saison en cours")}{tab("tous", "Tous")}{tab("anciens", "À relancer (non réinscrits)")}{tab("sante", "Certificat manquant / ancien")}{tab("participants", "Participants non adhérents")}{isAdmin(me) && tab("archives", "Archives")}</div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Nom</th><th className="px-4 py-2">Contact</th><th className="px-4 py-2">Cours</th><th className="px-4 py-2">Adhésion</th><th className="px-4 py-2">Santé</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((m) => {
              const st = m.memberships[0]?.status; const age = ageAt(m.birthDate);
              return (
                <tr key={m.id} className="relative hover:bg-slate-50">
                  <td className="px-4 py-2.5">{/* toute la ligne mène à la fiche */}<Link href={`/gestion/adherents/${m.id}`} className="font-semibold text-slate-900 after:absolute after:inset-0 hover:underline"><span className="surname">{m.lastName}</span> {m.firstName}</Link>{age != null && age < 18 && <Badge className="ml-2 bg-violet-100 text-violet-700">mineur</Badge>}{m.user?.passwordHash && <span title="Compte en ligne activé" className="ml-2 text-xs text-emerald-700">en ligne</span>}</td>
                  <td className="px-4 py-2 text-slate-600">{m.email && <a href={`mailto:${m.email}`} className="relative z-10 hover:underline">{m.email}</a>}<div className="text-xs">{m.phone}</div></td>
                  <td className="px-4 py-2"><ul className="space-y-0.5">{m.enrollments.map((e) => <li key={e.id} className="flex items-center gap-2 text-sm text-slate-700"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.group.color }} />{e.group.name}{e.status !== "ACTIF" && <span className="text-slate-500">({e.status.toLowerCase()})</span>}</li>)}</ul></td>
                  <td className="px-4 py-2">{m.client ? <span className="text-xs text-slate-500">cours pour {m.client.name}</span> : st ? <Badge className={MEMBERSHIP_STATUSES[st].color}>{MEMBERSHIP_STATUSES[st].label}</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td className="px-4 py-2 text-xs">{m.client && !m.healthDocAt ? <span className="text-slate-400">—</span> : m.healthDocAt ? <span className={m.healthDocAt < limit ? "text-amber-700" : "text-emerald-700"}>{date(m.healthDocAt)}</span> : <span className="text-rose-600">manquant</span>}</td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Aucun adhérent.</td></tr>}
          </tbody>
        </table>
      </div>
      {mails && <p className="mt-3 text-sm"><a href={`mailto:?bcc=${mails}`} className="text-link-600 hover:underline">Écrire à cette sélection ({list.filter((m) => m.email).length})</a> <span className="text-slate-500">(en copie cachée)</span></p>}
      {isAdmin(me) && (
        <details className="mt-6"><summary className="cursor-pointer text-sm text-link-600">Importer un fichier d&apos;adhérents (CSV / Excel enregistré en CSV)</summary>
          <div className="card mt-2 p-4"><p className="mb-2 text-xs text-slate-500">Première ligne : Prénom ; Nom ; E-mail ; Téléphone ; Naissance (jj/mm/aaaa) ; Adresse ; CP ; Ville. Les doublons sont ignorés.</p>
            <ActionForm action={importMembers} submit="Importer"><input name="file" type="file" aria-label="Fichier CSV à importer" accept=".csv,text/csv" className="input" /></ActionForm></div>
        </details>
      )}
    </div>
  );
}
