import { byCode } from "@/lib/questionnaires";
import { sdb } from "@/lib/sante";
import { ActionForm } from "@/components/ActionForm";
import { QuestionnaireFields } from "@/components/QuestionnaireForm";
import { sendAnswer } from "../../actions";

export const metadata = { title: "Questionnaire", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await sdb.answer.findUnique({ where: { token }, select: { code: true } });
  const q = a && byCode(a.code);
  if (!q) return <section className="mx-auto max-w-2xl px-5 py-14"><h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold">Lien expiré</h1><p className="mt-3 text-[#4d625c]">Ce questionnaire a déjà été rempli, ou le lien a été remplacé. Demandez un nouveau lien à votre encadrant(e).</p></section>;
  return (
    <section className="mx-auto max-w-3xl px-5 py-14">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">{q.title}</h1>
      <p className="mt-3 text-[#4d625c]">Environ {q.minutes} minutes. Il n&apos;y a pas de bonne ou de mauvaise réponse. Vos réponses sont transmises, chiffrées, à votre encadrant(e) seulement ; ce lien ne sert qu&apos;une fois.</p>
      <ActionForm action={sendAnswer.bind(null, token)} submit="Envoyer mes réponses" className="mt-8 space-y-8"><QuestionnaireFields q={q} /></ActionForm>
      <p className="mt-10 text-xs text-[#4d625c]">{q.source}</p>
    </section>
  );
}
