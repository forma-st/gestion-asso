import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { QUESTIONNAIRES, RESTRICTED } from "@/lib/questionnaires";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Questionnaires sport santé" };

export default async function Catalogue() {
  await requireStaff();
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Questionnaires" subtitle="Questionnaires validés du bilan (liste « Préparer mon bilan » de monbilansportsante.fr). Ils se remplissent depuis le dossier de la personne : au bilan sur tablette, ou chez elle par un lien à usage unique. Le score se calcule tout seul et suit l'évolution d'un bilan à l'autre." />
      <div className="grid gap-4 md:grid-cols-2">
        {QUESTIONNAIRES.map((q) => (
          <Card key={q.code} title={q.title}>
            <p className="text-sm text-slate-700">{q.purpose}</p>
            <p className="mt-2 text-xs text-slate-500">{q.minutes} min, {q.self ? "peut être rempli seul, par lien" : "se fait avec l'encadrant"}, {q.licence}</p>
            <Link href={`/gestion/sport-sante/questionnaires/${q.code}`} className="mt-3 inline-block text-sm text-link-600 hover:underline">Voir les questions et le calcul du score</Link>
          </Card>
        ))}
      </div>
      {RESTRICTED.length > 0 && (
        <Card title="Questionnaires sous licence, non reproduits">
          <ul className="divide-y divide-slate-100 text-sm">
            {RESTRICTED.map((r) => <li key={r.code} className="py-2.5"><b>{r.title}</b> <span className="text-slate-600">{r.purpose}</span><span className="block text-xs text-slate-500">{r.why} {r.where}</span></li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}
