import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date, eur, WEEKDAYS } from "@/lib/format";
import { Back, Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { FacilityFields } from "../FacilityFields";
import { deleteAgreement, saveAgreement, saveFacility, toggleFacility } from "../actions";

export const metadata = { title: "Installation" };

export default async function FacilityPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const f = await db.facility.findUnique({ where: { id }, include: { agreements: { orderBy: { startDate: "desc" } }, groups: { where: { active: true }, include: { season: true, intervenant: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] } } });
  if (!f) notFound();
  const admin = isAdmin(me);
  return (
    <div className="max-w-4xl space-y-5">
      <Back href="/gestion/installations">Installations</Back>
      <PageHeader title={f.name} subtitle={[f.address, f.city, f.owner].filter(Boolean).join(" · ")} actions={f.address && <a href={`https://www.google.com/maps/search/${encodeURIComponent(`${f.address} ${f.city ?? ""}`)}`} target="_blank" className="btn-secondary">Itinéraire</a>} />
      <Card title="Infos pratiques">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Contact</dt><dd>{f.contactName ?? "—"} {f.contactPhone && <a href={`tel:${f.contactPhone}`} className="text-link-600">{f.contactPhone}</a>} {f.contactEmail && <a href={`mailto:${f.contactEmail}`} className="text-link-600">{f.contactEmail}</a>}</dd></div>
          <div><dt className="text-xs text-slate-500">Capacité</dt><dd>{f.capacity ?? "—"}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Accès</dt><dd className="whitespace-pre-line">{f.access ?? "—"}</dd></div>
        </dl>
        <h3 className="mt-4 text-sm font-semibold">Créneaux utilisés</h3>
        <ul className="mt-1 text-sm">{f.groups.map((g) => <li key={g.id}><Link href={`/gestion/groupes/${g.id}`} className="hover:underline">{WEEKDAYS[g.weekday]} {g.startTime}–{g.endTime} · {g.name}</Link> <span className="text-xs text-slate-500">{g.season.label}{g.intervenant ? ` · ${g.intervenant.name}` : ""}</span></li>)}{!f.groups.length && <li className="text-slate-500">Aucun.</li>}</ul>
      </Card>
      <Card title="Conventions de mise à disposition">
        <ul className="divide-y divide-slate-100 text-sm">
          {f.agreements.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-2"><b>{a.title}</b><span className="text-slate-500">du {date(a.startDate)}{a.endDate ? ` au ${date(a.endDate)}` : ""}</span>{a.endDate && a.endDate < new Date() && <Badge className="bg-rose-100 text-rose-700">expirée</Badge>}{a.fee ? <span className="text-xs">redevance {eur(a.fee)}</span> : <span className="text-xs text-emerald-700">gratuite</span>}
              {a.slots && <span className="w-full text-xs text-slate-500">Créneaux : {a.slots}</span>}
              <span className="ml-auto flex gap-3 text-xs">{a.fileUrl && <a href={a.fileUrl} target="_blank" className="text-link-600 hover:underline">document</a>}{admin && <form action={deleteAgreement.bind(null, a.id)}><button className="text-slate-400 hover:text-rose-600">supprimer</button></form>}</span></li>
          ))}
          {!f.agreements.length && <li className="py-2 text-slate-500">Aucune convention enregistrée.</li>}
        </ul>
        {admin && <details className="mt-3"><summary className="cursor-pointer text-sm text-link-600">+ Ajouter une convention</summary>
          <ActionForm action={saveAgreement.bind(null, f.id)} submit="Enregistrer" reset className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="label">Intitulé</span><input name="title" placeholder={`Convention ${new Date().getFullYear()}-${new Date().getFullYear() + 1} avec ${f.owner ?? "la mairie"}`} className="input" /></label>
            <label><span className="label">Début</span><input name="startDate" type="date" className="input" /></label>
            <label><span className="label">Fin (rappel 2 mois avant)</span><input name="endDate" type="date" className="input" /></label>
            <label><span className="label">Créneaux accordés</span><input name="slots" placeholder="mercredi 18h-21h, jeudi 9h-11h hors vacances" className="input" /></label>
            <label><span className="label">Redevance annuelle (€)</span><input name="fee" inputMode="decimal" className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Document signé (PDF)</span><input name="file" type="file" accept="application/pdf,image/*" className="input" /></label>
          </ActionForm></details>}
      </Card>
      {admin && <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold">Modifier</summary><div className="border-t border-slate-100 p-5"><ActionForm action={saveFacility.bind(null, f.id)} submit="Enregistrer"><FacilityFields f={f} /></ActionForm><form action={toggleFacility.bind(null, f.id)} className="mt-3"><button data-confirm="Changer l'état de cette salle ?" className="text-xs text-slate-500 hover:underline">{f.active ? "Ne plus utiliser" : "Réactiver"}</button></form></div></details>}
    </div>
  );
}
