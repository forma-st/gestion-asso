import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { date } from "@/lib/format";
import { DOCS, docById } from "@/lib/officialDocs";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { DocForm } from "./DocForm";
import { addDeadline, completeDeadline, createDefaultDeadlines, deleteDeadline } from "./actions";

export const metadata = { title: "Secrétariat" };
const CAT: Record<string, string> = { AG: "Assemblée générale", PREFECTURE: "Préfecture", FINANCES: "Finances", ASSURANCE: "Assurance", SUBVENTION: "Subventions", ADHESIONS: "Adhésions", AUTRE: "Autre" };

export default async function Secretariat() {
  await requireAdmin();
  const now = new Date();
  const [deadlines, facilities, recent] = await Promise.all([
    db.deadline.findMany({ where: { doneAt: null }, orderBy: { dueDate: "asc" } }),
    db.facility.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.document.findMany({ where: { notes: "Généré depuis le Secrétariat" }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const groups = [...new Set(DOCS.map((d) => d.group))];
  const days = (d: Date) => Math.ceil((+d - +now) / 864e5);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Secrétariat" subtitle="La vie administrative de l'association : l'échéancier avec ses rappels, et les documents officiels générés à partir de vos données (assemblée générale, préfecture, bureau, finances, conventions)."
        actions={<Link href="/gestion/documents" className="btn-secondary">Registre des documents</Link>} />

      <Card title="Échéancier" actions={<span className="text-xs text-slate-500">Rappel au bureau 30 jours et 7 jours avant</span>}>
        {deadlines.length ? (
          <ul className="divide-y divide-slate-100">
            {deadlines.map((d) => { const n = days(d.dueDate); const doc = d.docKind ? docById(d.docKind) : null; return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className={`w-28 shrink-0 font-semibold tabular-nums ${n < 0 ? "text-rose-700" : n <= 30 ? "text-amber-800" : "text-slate-600"}`}>{date(d.dueDate)}</span>
                <span className="min-w-[12rem] flex-1"><b>{d.title}</b>{d.notes && <span className="block text-xs text-slate-500">{d.notes}</span>}</span>
                <Badge className="bg-slate-100 text-slate-600">{CAT[d.category] ?? d.category}</Badge>
                {n < 0 ? <Badge className="bg-rose-100 text-rose-700">en retard</Badge> : n <= 30 ? <Badge className="bg-amber-100 text-amber-800">dans {n} j</Badge> : null}
                {doc && <a href={`#doc-${doc.id}`} className="text-xs font-semibold text-link-600 hover:underline">{doc.title}</a>}
                <form action={completeDeadline.bind(null, d.id)}><button className="btn-secondary py-1 text-xs" data-confirm={d.recurrence === "ANNUELLE" ? "Marquer comme fait ? L'échéance sera reportée à l'an prochain." : "Marquer comme fait ?"}>Fait</button></form>
                <form action={deleteDeadline.bind(null, d.id)}><button className="text-xs text-slate-500 hover:text-rose-700" data-confirm="Supprimer cette échéance ?" aria-label={`Supprimer l'échéance ${d.title}`}>✕</button></form>
              </li>); })}
          </ul>
        ) : (
          <div className="space-y-2 text-sm"><p className="text-slate-600">Aucune échéance. Partez de l&apos;échéancier type d&apos;une association sportive (assemblée générale, déclaration des dirigeants, subventions, assurance, Pass&apos;Sport, reçus fiscaux…), puis ajustez les dates.</p>
            <form action={createDefaultDeadlines}><button className="btn-primary">Créer l&apos;échéancier type</button></form></div>
        )}
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-link-600">+ Ajouter une échéance</summary>
          <ActionForm action={addDeadline} submit="Ajouter" reset className="mt-3 grid gap-3 sm:grid-cols-4">
            <label className="sm:col-span-2"><span className="label">Intitulé</span><input name="title" placeholder="Renouveler la convention du dojo" className="input" /></label>
            <label><span className="label">Date</span><input name="dueDate" type="date" className="input" /></label>
            <label><span className="label">Catégorie</span><select name="category" className="input">{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label><span className="label">Répétition</span><select name="recurrence" className="input"><option value="ANNUELLE">Chaque année</option><option value="AUCUNE">Une seule fois</option></select></label>
            <label><span className="label">Document associé</span><select name="docKind" className="input"><option value="">—</option>{DOCS.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
            <label className="sm:col-span-2"><span className="label">Note</span><input name="notes" className="input" /></label>
          </ActionForm>
        </details>
      </Card>

      {groups.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-lg">{g}</h2>
          <div className="card divide-y divide-slate-200">
            {DOCS.filter((d) => d.group === g).map((d) => (
              <details key={d.id} id={`doc-${d.id}`} className="group px-5 py-3">
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3"><b>{d.title}</b><span className="text-sm text-slate-600">{d.hint}</span><span className="ml-auto text-sm font-semibold text-link-600 group-open:hidden">Préparer</span></summary>
                <DocForm id={d.id} params={d.params.map(({ k, label, type, def }) => ({ k, label, type, def }))} facilities={facilities} />
              </details>
            ))}
          </div>
        </section>
      ))}

      {recent.length > 0 && (
        <Card title="Derniers documents générés" actions={<Link href="/gestion/documents" className="text-sm font-semibold text-link-600 hover:underline">Tout le registre</Link>}>
          <ul className="divide-y divide-slate-100 text-sm">{recent.map((d) => <li key={d.id} className="flex items-center gap-3 py-2"><a href={d.fileUrl ?? "#"} target="_blank" className="flex-1 font-medium text-link-600 hover:underline">{d.title}</a><span className="text-xs text-slate-500">{date(d.createdAt)}</span><Badge className="bg-slate-100 text-slate-600">{({ BUREAU: "bureau", INTERVENANTS: "intervenants", ADHERENTS: "adhérents", PUBLIC: "public" } as Record<string, string>)[d.visibility]}</Badge></li>)}</ul>
        </Card>
      )}
    </div>
  );
}
