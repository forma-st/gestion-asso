import { QAAP, STAGES, sdb } from "@/lib/sante";
import { ActionForm } from "@/components/ActionForm";
import { sendPrealable } from "../../actions";

export const metadata = { title: "Questionnaire avant le bilan", robots: { index: false } };

export default async function Questionnaire({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = await sdb.beneficiary.findUnique({ where: { formToken: token }, select: { id: true } });
  if (!ok) return <section className="mx-auto max-w-2xl px-5 py-14"><h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold">Lien expiré</h1><p className="mt-3 text-[#4d625c]">Ce questionnaire a déjà été rempli, ou le lien a été remplacé. Demandez-en un nouveau à votre encadrante.</p></section>;
  const yn = (name: string) => (
    <span className="flex shrink-0 gap-2">
      {["oui", "non"].map((v) => <label key={v} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-full border border-[#b9cbc5] bg-[#fff] px-4 has-[:checked]:border-[#1d5e50] has-[:checked]:bg-[#e3ece9]"><input type="radio" name={name} value={v} required /> {v}</label>)}
    </span>
  );
  return (
    <section className="mx-auto max-w-3xl px-5 py-14">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">Avant votre bilan</h1>
      <p className="mt-3 text-[#4d625c]">Dix minutes pour mieux vous connaître. Vos réponses sont transmises, chiffrées, à votre encadrante seulement ; ce lien ne sert qu&apos;une fois.</p>
      <ActionForm action={sendPrealable.bind(null, token)} submit="Envoyer mes réponses" className="mt-8 space-y-10">
        <fieldset>
          <legend className="text-xl font-semibold">Votre santé</legend>
          <p className="mt-1 text-[15px] text-[#4d625c]">Questionnaire Q-AAP+. Un « oui » n&apos;empêche pas de participer : nous demanderons simplement l&apos;avis de votre médecin.</p>
          <ol className="mt-4 divide-y divide-[#e1e9e6]">
            {QAAP.map((q, i) => <li key={i} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><span>{i + 1}. {q}</span>{yn(`q${i}`)}</li>)}
          </ol>
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-xl font-semibold">Votre activité</legend>
          <label><span className="label">Combien de fois par semaine faites-vous au moins 20 minutes d&apos;effort qui essouffle ?</span><input name="vigorous" inputMode="numeric" className="input" /></label>
          <label><span className="label">Et au moins 30 minutes d&apos;activité modérée (marche rapide, jardinage) ?</span><input name="moderate" inputMode="numeric" className="input" /></label>
          <label className="sm:col-span-2"><span className="label">Où en êtes-vous ?</span><select name="stage" className="input"><option value="">Je ne sais pas</option>{STAGES.map((s) => <option key={s} value={s}>{s.split(" : ")[1].replace(/^./, (c) => c.toUpperCase())}</option>)}</select></label>
          <label><span className="label">Votre douleur habituelle, de 0 (aucune) à 10</span><input name="pain" inputMode="numeric" className="input" /></label>
        </fieldset>
        <fieldset className="grid gap-4">
          <legend className="mb-2 text-xl font-semibold">Vos envies</legend>
          <label><span className="label">Qu&apos;aimeriez-vous pouvoir refaire, ou faire mieux ?</span><textarea name="goals" rows={3} className="input" /></label>
          <label><span className="label">Qu&apos;est-ce qui vous inquiète ?</span><textarea name="worries" rows={3} className="input" /></label>
        </fieldset>
      </ActionForm>
    </section>
  );
}
