import { ORIGINS } from "@/lib/sante";
import { ActionForm } from "@/components/ActionForm";
import { sendInquiry } from "../actions";

export const metadata = { title: "Demander un premier rendez-vous" };

export default function Demande() {
  return (
    <section className="mx-auto max-w-2xl px-5 py-14">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">Demander un premier rendez-vous</h1>
      <p className="mt-3 text-[#4d625c]">Laissez vos coordonnées : nous vous rappelons pour fixer le bilan d&apos;entrée. Ne détaillez pas votre santé ici, nous en parlerons ensemble.</p>
      <ActionForm action={sendInquiry} submit="Envoyer ma demande" reset className="mt-8 grid gap-4 sm:grid-cols-2">
        <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        <label><span className="label">Prénom</span><input name="firstName" autoComplete="given-name" className="input" required /></label>
        <label><span className="label">Nom</span><input name="lastName" autoComplete="family-name" className="input" required /></label>
        <label><span className="label">Téléphone</span><input name="phone" type="tel" autoComplete="tel" className="input" /></label>
        <label><span className="label">E-mail</span><input name="email" type="email" autoComplete="email" className="input" /></label>
        <label><span className="label">Ville</span><input name="city" autoComplete="address-level2" className="input" /></label>
        <label><span className="label">Vous venez</span><select name="origin" className="input">{Object.entries(ORIGINS).map(([k, v]) => <option key={k} value={k}>{k === "PRESCRIPTION" ? "Avec une prescription de mon médecin" : v}</option>)}</select></label>
        <label className="sm:col-span-2"><span className="label">Un mot pour nous (facultatif)</span><textarea name="message" rows={3} className="input" placeholder="Vos disponibilités, une question…" /></label>
        <label className="flex items-start gap-2 text-[15px] sm:col-span-2"><input type="checkbox" name="agree" className="mt-1.5" /> J&apos;accepte d&apos;être recontacté(e) par l&apos;association pour ce programme. Ces coordonnées ne servent à rien d&apos;autre.</label>
      </ActionForm>
    </section>
  );
}
