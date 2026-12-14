import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { byCode } from "@/lib/questionnaires";
import { Back, Card, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import { QuestionnaireFields } from "@/components/QuestionnaireForm";

export const metadata = { title: "Questionnaire" };

/** Version vierge, à lire ou à imprimer pour un bilan sur papier. */
export default async function Blank({ params }: { params: Promise<{ code: string }> }) {
  await requireStaff();
  const q = byCode((await params).code);
  if (!q) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <div className="print:hidden"><Back href="/gestion/sport-sante/questionnaires">Questionnaires</Back></div>
      <PageHeader title={q.title} subtitle={q.purpose} actions={<PrintButton />} />
      <Card><QuestionnaireFields q={q} /></Card>
      <Card title="Calcul du score"><p className="whitespace-pre-line text-sm text-slate-700">{q.scoring}</p></Card>
      <p className="text-xs text-slate-500">{q.source}. {q.licence}.</p>
    </div>
  );
}
