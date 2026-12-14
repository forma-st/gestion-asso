import { notFound } from "next/navigation";
import { byCode } from "@/lib/questionnaires";
import { type Person, logAccess, requireSante, sdb, unseal } from "@/lib/sante";
import { Back, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { QuestionnaireFields } from "@/components/QuestionnaireForm";
import { fillAnswer } from "../../../questionnaires/actions";

export const metadata = { title: "Questionnaire" };

/** Questionnaire rempli pendant le bilan, sur tablette, avec la personne. */
export default async function Fill({ params }: { params: Promise<{ id: string; code: string }> }) {
  const { id, code } = await params;
  const u = await requireSante();
  const q = byCode(code);
  const b = await sdb.beneficiary.findUnique({ where: { id }, select: { enc: true } });
  if (!q || !b) notFound();
  await logAccess(u.id, id, `ouverture du questionnaire ${q.title}`);
  const p = unseal<Person>(b.enc);
  return (
    <div className="max-w-3xl space-y-6">
      <Back href={`/gestion/sport-sante/${id}#questionnaires`}>{p.firstName} {p.lastName}</Back>
      <PageHeader title={q.title} subtitle={`${q.purpose} Environ ${q.minutes} minutes.`} />
      <Card>
        <ActionForm action={fillAnswer.bind(null, id, code)} submit="Enregistrer et calculer le score"><QuestionnaireFields q={q} /></ActionForm>
      </Card>
      <p className="text-xs text-slate-500">{q.source}</p>
    </div>
  );
}
