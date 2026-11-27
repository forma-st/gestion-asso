import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date, WEEKDAYS } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { FacilityFields } from "./FacilityFields";
import { saveFacility } from "./actions";

export const metadata = { title: "Installations" };

export default async function Facilities() {
  const me = await requireStaff();
  const list = await db.facility.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { agreements: { orderBy: { startDate: "desc" }, take: 1 }, groups: { where: { active: true, season: { current: true } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] } } });
  const soon = new Date(Date.now() + 60 * 864e5);
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🏟️ Installations" subtitle="Salles, gymnases, dojos : accès, contacts et conventions de mise à disposition." />
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((f) => { const ag = f.agreements[0]; const exp = ag?.endDate; return (
          <Link key={f.id} href={`/gestion/installations/${f.id}`} className={`card block p-4 hover:shadow-md ${f.active ? "" : "opacity-50"}`}>
            <div className="flex items-start justify-between gap-2"><b>{f.name}</b>{exp && (exp < new Date() ? <Badge className="bg-rose-100 text-rose-700">convention expirée</Badge> : exp < soon ? <Badge className="bg-amber-100 text-amber-800">convention à renouveler</Badge> : <Badge className="bg-emerald-100 text-emerald-700">convention jusqu&apos;au {date(exp)}</Badge>)}{!ag && <Badge className="bg-slate-100 text-slate-500">sans convention</Badge>}</div>
            <div className="mt-1 text-sm text-slate-500">{[f.address, f.city].filter(Boolean).join(", ")}{f.owner ? ` · ${f.owner}` : ""}</div>
            <ul className="mt-2 text-xs text-slate-600">{f.groups.map((g) => <li key={g.id}>· {WEEKDAYS[g.weekday]} {g.startTime}–{g.endTime} : {g.name}</li>)}</ul>
          </Link>); })}
      </div>
      {!list.length && <p className="text-sm text-slate-500">Aucune installation.</p>}
      {isAdmin(me) && <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouvelle installation</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveFacility.bind(null, null)} submit="Créer"><FacilityFields /></ActionForm></div></details>}
    </div>
  );
}
