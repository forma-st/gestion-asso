import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addDocument, deleteDocument, setVisibility } from "./actions";

export const metadata = { title: "Documents" };
const CATS: Record<string, string> = { STATUTS: "Statuts et déclarations", REGLEMENT: "Règlement intérieur", AG: "Assemblées générales", CA: "Bureau / conseil d'administration", CONVENTION: "Conventions de mise à disposition", ASSURANCE: "Assurances", SUBVENTION: "Subventions", BANQUE: "Banque", RAPPORT: "Rapports et comptes annuels", AUTRE: "Autres" };
const VIS: Record<string, [string, string]> = { BUREAU: ["Bureau", "bg-slate-100 text-slate-600"], INTERVENANTS: ["Intervenants", "bg-sky-100 text-sky-800"], ADHERENTS: ["Adhérents", "bg-emerald-100 text-emerald-700"], PUBLIC: ["Public (site)", "bg-amber-100 text-amber-800"] };

/** Pièces qu'une association loi 1901 doit pouvoir produire (contrôle, subvention, banque, fédération). */
const CHECKLIST: { cat: string; label: string; hint: string }[] = [
  { cat: "STATUTS", label: "Statuts à jour signés", hint: "et chaque modification déclarée en préfecture" },
  { cat: "STATUTS", label: "Récépissé de déclaration / extrait JO", hint: "RNA, publication au Journal officiel" },
  { cat: "REGLEMENT", label: "Règlement intérieur", hint: "s'il est prévu par les statuts" },
  { cat: "AG", label: "PV de la dernière assemblée générale", hint: "avec feuille d'émargement et rapports" },
  { cat: "CA", label: "Liste des dirigeants", hint: "changements déclarés sous 3 mois (Le Compte Asso)" },
  { cat: "ASSURANCE", label: "Attestation d'assurance responsabilité civile", hint: "obligatoire pour une association sportive (art. L321-1 code du sport)" },
  { cat: "RAPPORT", label: "Comptes annuels approuvés", hint: "compte de résultat + bilan ou état de trésorerie" },
  { cat: "CONVENTION", label: "Conventions d'occupation des salles", hint: "voir Installations" },
  { cat: "AUTRE", label: "Contrôle d'honorabilité des intervenants", hint: "obligatoire pour les éducateurs sportifs (art. L212-9)" },
];

export default async function Documents() {
  const me = await requireStaff();
  const admin = isAdmin(me);
  const docs = await db.document.findMany({ where: admin ? {} : { visibility: { in: ["INTERVENANTS", "ADHERENTS", "PUBLIC"] } }, orderBy: [{ category: "asc" }, { date: "desc" }] });
  const soon = new Date(Date.now() + 60 * 864e5);
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Documents" subtitle="Registre administratif de l'association, avec qui peut voir quoi et les dates d'échéance." actions={admin && <a href="/gestion/secretariat" className="btn-primary">Générer un document officiel</a>} />
      {admin && (
        <Card title="Conformité : pièces à tenir à jour">
          <ul className="grid gap-1 text-sm sm:grid-cols-2">{CHECKLIST.map((c) => { const ok = docs.some((d) => d.category === c.cat && (!d.expiresAt || d.expiresAt > new Date())); return <li key={c.label} className="flex gap-2"><span className={`w-4 shrink-0 font-semibold ${ok ? "text-emerald-700" : "text-slate-300"}`} aria-label={ok ? "à jour" : "manquant"}>{ok ? "✓" : "○"}</span><span><b className="font-medium">{c.label}</b> <span className="text-xs text-slate-500">— {c.hint}</span></span></li>; })}</ul>
        </Card>
      )}
      {Object.entries(CATS).map(([k, label]) => { const list = docs.filter((d) => d.category === k); if (!list.length) return null; return (
        <Card key={k} title={label}>
          <ul className="divide-y divide-slate-100 text-sm">{list.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
              <a href={d.fileUrl ?? "#"} target="_blank" className="font-medium text-link-600 hover:underline">{d.title}</a><span className="text-xs text-slate-500">{date(d.date)}</span>
              {d.expiresAt && <Badge className={d.expiresAt < new Date() ? "bg-rose-100 text-rose-700" : d.expiresAt < soon ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}>échéance {date(d.expiresAt)}</Badge>}
              <span className="ml-auto flex items-center gap-2">{admin ? <form className="flex gap-1">{Object.entries(VIS).map(([v, [l, c]]) => <button key={v} formAction={setVisibility.bind(null, d.id, v)} className={`rounded-full px-2 py-0.5 text-xs ${d.visibility === v ? c : "text-slate-400 hover:bg-slate-50"}`}>{l}</button>)}</form> : <Badge className={VIS[d.visibility][1]}>{VIS[d.visibility][0]}</Badge>}
                {admin && <form action={deleteDocument.bind(null, d.id)}><button data-confirm="Supprimer ce document ?" className="text-xs text-slate-400 hover:text-rose-600">✕</button></form>}</span>
              {d.notes && <p className="w-full text-xs text-slate-500">{d.notes}</p>}
            </li>))}</ul>
        </Card>); })}
      {!docs.length && <p className="text-sm text-slate-500">Aucun document.</p>}
      {admin && (
        <details className="card" open={!docs.length}><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Ajouter un document</summary>
          <div className="border-t border-slate-100 p-5">
            <ActionForm action={addDocument} submit="Ajouter" reset className="grid gap-3 sm:grid-cols-3">
              <label className="sm:col-span-2"><span className="label">Titre</span><input name="title" placeholder="PV de l'AG du 14 juin 2026" className="input" /></label>
              <label><span className="label">Catégorie</span><select name="category" className="input">{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label><span className="label">Fichier</span><input name="file" type="file" className="input" /></label>
              <label><span className="label">ou lien</span><input name="link" placeholder="https://…" className="input" /></label>
              <label><span className="label">Visible par</span><select name="visibility" className="input">{Object.entries(VIS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label><span className="label">Date du document</span><input name="date" type="date" className="input" /></label>
              <label><span className="label">Échéance (rappel)</span><input name="expiresAt" type="date" className="input" /></label>
              <label><span className="label">Note</span><input name="notes" className="input" /></label>
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}
