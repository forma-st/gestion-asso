"use client";
import { useActionState, useMemo, useState } from "react";
import { joinOnline } from "./actions";

type F = { id: string; label: string; description: string | null; price: number; kind: string; reduced: boolean };
type G = { id: string; name: string; when: string; full: boolean; level: string | null };

// définis hors du composant : sinon les champs seraient recréés (et vidés) à chaque clic
const Step = ({ n, t }: { n: number; t: string }) => <h2 className="flex items-center gap-3 text-xl font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-full text-sm text-[#fff]" style={{ background: "var(--site)" }}>{n}</span>{t}</h2>;
const I = ({ name, label, type = "text", req = false, ac }: { name: string; label: string; type?: string; req?: boolean; ac?: string }) => <label><span className="label">{label}{req ? " *" : ""}</span><input name={name} type={type} required={req} autoComplete={ac} className="input" /></label>;

/** Formulaire d'adhésion en ligne (total calculé en direct ; le serveur recalcule et fait foi). */
export function JoinForm({ origin = "", seasonId, formulas, groups, helloasso, charter, healthRule, passSport }: { origin?: string; seasonId: string; formulas: F[]; groups: G[]; helloasso: boolean; charter: string; healthRule: string; passSport: string }) {
  const [state, run, pending] = useActionState(joinOnline, null);
  const [picked, setPicked] = useState<string[]>(formulas.filter((f) => f.kind === "ADHESION").map((f) => f.id));
  const [pay, setPay] = useState(helloasso ? "HELLOASSO" : "SUR_PLACE");
  const total = useMemo(() => formulas.filter((f) => picked.includes(f.id)).reduce((a, f) => a + f.price, 0), [picked, formulas]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <form action={run} className="space-y-8">
      <input type="hidden" name="seasonId" value={seasonId} />
      {origin && <input type="hidden" name="origine" value={origin} />}
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <section className="site-card space-y-4 p-6">
        <Step n={1} t="Vos coordonnées" />
        <div className="grid gap-3 sm:grid-cols-2">
          <I name="firstName" label="Prénom" req ac="given-name" /><I name="lastName" label="Nom" req ac="family-name" />
          <I name="email" label="E-mail" type="email" req ac="email" /><I name="phone" label="Téléphone" type="tel" ac="tel" />
          <I name="birthDate" label="Date de naissance" type="date" /><label><span className="label">Genre</span><select name="gender" className="input"><option value="">—</option><option value="F">Femme</option><option value="H">Homme</option><option value="X">Autre</option></select></label>
          <label className="sm:col-span-2"><span className="label">Adresse</span><input name="address" autoComplete="street-address" className="input" /></label>
          <I name="postalCode" label="Code postal" ac="postal-code" /><I name="city" label="Ville" ac="address-level2" />
          <I name="emergencyName" label="Personne à prévenir en cas d'urgence" /><I name="emergencyPhone" label="Son téléphone" type="tel" />
        </div>
        <details className="text-sm"><summary className="cursor-pointer text-[var(--site)]">Inscription d&apos;un mineur : responsable légal</summary><div className="mt-2 grid gap-3 sm:grid-cols-2"><I name="guardianName" label="Nom du responsable légal" /><I name="guardianPhone" label="Téléphone" type="tel" /></div></details>
      </section>

      <section className="site-card space-y-4 p-6">
        <Step n={2} t="Formule et cours" />
        {([["ADHESION", "Adhésion"], ["COTISATION", "À l'année"], ["CARTE", "À la carte"], ["AUTRE", "Autres"]] as const).map(([k, t]) => { const fs = formulas.filter((f) => (k === "AUTRE" ? !["ADHESION", "COTISATION", "CARTE"].includes(f.kind) : f.kind === k)); return fs.length ? (
          <div key={k} className="space-y-2"><p className="text-sm font-semibold text-[#5d6862]">{t}{k === "CARTE" && " : une séance décomptée à chaque venue, sur le cours de votre choix"}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {fs.map((f) => (
            <label key={f.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition ${picked.includes(f.id) ? "border-[var(--site)] bg-[color-mix(in_srgb,var(--site)_6%,#fff)]" : "border-[#ece8e1]"}`}>
              <input type="checkbox" name="formula" value={f.id} checked={picked.includes(f.id)} onChange={() => toggle(f.id)} className="mt-1 accent-[var(--site)]" />
              <span className="flex-1"><b>{f.label}</b>{f.reduced && <span className="ml-1 text-xs text-[#5d6862]">(sur justificatif)</span>}{f.description && <span className="block text-sm text-[#5d6862]">{f.description}</span>}</span>
              <b style={{ color: "var(--site)" }}>{f.price.toFixed(2).replace(".", ",")} €</b>
            </label>
          ))}
        </div></div>) : null; })}
        {groups.length > 0 && <div><span className="label">Cours souhaité(s)</span><div className="grid gap-2 sm:grid-cols-2">{groups.map((g) => <label key={g.id} className="flex items-center gap-2 rounded-xl bg-[#f6f4ef] px-3 py-2 text-sm"><input type="checkbox" name="group" value={g.id} className="accent-[var(--site)]" /><span className="flex-1"><b>{g.name}</b>, {g.when}{g.level ? `, ${g.level}` : ""}</span>{g.full && <span className="text-xs text-[#b42318]">liste d&apos;attente</span>}</label>)}</div></div>}
      </section>

      <section className="site-card space-y-4 p-6">
        <Step n={3} t="Santé et engagements" />
        {healthRule !== "AUCUN" && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="health" className="mt-1 accent-[var(--site)]" /><span>{healthRule === "CERTIFICAT" ? "Je m'engage à fournir un certificat médical de non contre-indication à la pratique du yoga lors du premier cours." : "J'atteste avoir rempli le questionnaire de santé et répondu NON à toutes les questions (sinon, je fournirai un certificat médical)."}</span></label>}
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="charter" required className="mt-1 accent-[var(--site)]" /><span>{charter} *</span></label>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="imageConsent" className="mt-1 accent-[var(--site)]" /><span>J&apos;autorise l&apos;association à utiliser des photos où j&apos;apparais (site, réseaux, affiches).</span></label>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="rgpd" required className="mt-1 accent-[var(--site)]" /><span>J&apos;accepte que mes données soient utilisées par l&apos;association pour la gestion de mon adhésion (jamais transmises à des tiers, hors assurance / fédération). Je peux y accéder, les corriger ou demander leur effacement. *</span></label>
      </section>

      <section className="site-card space-y-4 p-6">
        <Step n={4} t="Règlement" />
        <div className="flex items-baseline justify-between rounded-2xl bg-[#f6f4ef] px-5 py-4"><span>Total</span><b className="text-3xl" style={{ color: "var(--site)" }}>{total.toFixed(2).replace(".", ",")} €</b></div>
        <div className="grid gap-2 sm:grid-cols-2">
          {helloasso && <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 ${pay === "HELLOASSO" ? "border-[var(--site)]" : "border-[#ece8e1]"}`}><input type="radio" name="pay" value="HELLOASSO" checked={pay === "HELLOASSO"} onChange={() => setPay("HELLOASSO")} className="mt-1" /><span><b>Carte bancaire en ligne</b><span className="block text-sm text-[#5d6862]">Paiement sécurisé via HelloAsso, sans frais pour l&apos;association.</span></span></label>}
          <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 ${pay === "SUR_PLACE" ? "border-[var(--site)]" : "border-[#ece8e1]"}`}><input type="radio" name="pay" value="SUR_PLACE" checked={pay === "SUR_PLACE"} onChange={() => setPay("SUR_PLACE")} className="mt-1" /><span><b>Au premier cours</b><span className="block text-sm text-[#5d6862]">Chèque(s), espèces, ANCV, virement.</span></span></label>
        </div>
        {pay === "SUR_PLACE" && <div className="grid gap-3 sm:grid-cols-2"><label><span className="label">Je réglerai par</span><select name="payMethod" className="input"><option>chèque en 1 fois</option><option>3 chèques (encaissés oct., janv., avril)</option><option>espèces</option><option>virement</option><option>Chèques-Vacances / Coupon Sport</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="passSport" /> J&apos;ai un code Pass&apos;Sport ({passSport} € déduits)</label></div>}
        {state?.error && <p role="alert" className="rounded-xl bg-[#fdecea] px-4 py-2 text-sm text-[#b42318]">{state.error}</p>}
        <button className="site-btn w-full py-4 text-lg" disabled={pending || !picked.length}>{pending ? "Envoi…" : pay === "HELLOASSO" ? "Valider et payer en ligne" : "Valider mon adhésion"}</button>
      </section>
    </form>
  );
}
