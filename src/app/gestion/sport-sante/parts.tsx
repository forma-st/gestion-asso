import { type Person, LEVELS, LIMITS, ORIGINS, PATHOLOGIES, QAAP, STAGES, TESTS, hdsReady, keyReady } from "@/lib/sante";

/** Avertissement tant que la base n'est pas chez un hébergeur certifié HDS. */
export function HdsNotice() {
  if (!keyReady()) return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><b>Clé de chiffrement absente.</b> Ajoutez SANTE_KEY (32 octets en base64) aux variables d&apos;environnement : sans elle, aucun dossier ne peut être enregistré.</p>;
  if (hdsReady()) return null;
  return <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>Mode préparation.</b> Les dossiers sont chiffrés, mais la base n&apos;est pas encore chez un hébergeur certifié HDS : n&apos;enregistrez que des données d&apos;essai. Pour passer en réel, renseignez SANTE_DATABASE_URL (base HDS) puis SANTE_HDS=1.</p>;
}

const fs = "rounded-xl border border-slate-200 p-4";
const lg = "mb-3 text-sm font-semibold";

/** Identité, prescription, pathologies, limitations, objectifs, consentement. */
export function PersonFields({ p, members, memberId }: { p?: Person; members: { id: string; firstName: string; lastName: string }[]; memberId?: string | null }) {
  return (
    <>
      <fieldset className={`${fs} grid gap-3 sm:grid-cols-3`}>
        <legend className={lg}>Identité</legend>
        <label><span className="label">Prénom</span><input name="firstName" defaultValue={p?.firstName} className="input" required /></label>
        <label><span className="label">Nom</span><input name="lastName" defaultValue={p?.lastName} className="input" required /></label>
        <label><span className="label">Date de naissance</span><input name="birthDate" type="date" defaultValue={p?.birthDate} className="input" /></label>
        <label><span className="label">Sexe (normes des tests)</span><select name="sex" defaultValue={p?.sex ?? ""} className="input"><option value="">Non précisé</option><option value="F">Femme</option><option value="H">Homme</option></select></label>
        <label><span className="label">Téléphone</span><input name="phone" type="tel" defaultValue={p?.phone} className="input" /></label>
        <label><span className="label">E-mail</span><input name="email" type="email" defaultValue={p?.email} className="input" /></label>
        <label><span className="label">Ville</span><input name="city" defaultValue={p?.city} className="input" /></label>
        <label><span className="label">Venu par</span><select name="origin" defaultValue={p?.origin ?? "PRESCRIPTION"} className="input">{Object.entries(ORIGINS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span className="label">Fiche adhérent</span><select name="memberId" defaultValue={memberId ?? ""} className="input"><option value="">Pas encore adhérent</option>{members.map((m) => <option key={m.id} value={m.id}>{m.lastName} {m.firstName}</option>)}</select></label>
      </fieldset>

      <fieldset className={`${fs} grid gap-3 sm:grid-cols-3`}>
        <legend className={lg}>Prescription</legend>
        <label><span className="label">Médecin prescripteur</span><input name="prescriber" defaultValue={p?.prescriber} className="input" placeholder="Dr …" /></label>
        <label><span className="label">Contact du médecin</span><input name="prescriberContact" defaultValue={p?.prescriberContact} className="input" placeholder="Cabinet, e-mail, téléphone" /></label>
        <span className="grid grid-cols-2 gap-2">
          <label><span className="label">Date</span><input name="prescriptionDate" type="date" defaultValue={p?.prescriptionDate} className="input" /></label>
          <label><span className="label">Durée (mois)</span><input name="prescriptionMonths" inputMode="numeric" defaultValue={p?.prescriptionMonths} className="input" placeholder="3 à 6" /></label>
        </span>
        <div className="sm:col-span-3">
          <span className="label">Pathologies et facteurs de risque</span>
          <div className="flex flex-wrap gap-2">
            {Object.entries(PATHOLOGIES).map(([k, v]) => (
              <label key={k} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 sm:min-h-9"><input type="checkbox" name="pathologies" value={k} defaultChecked={p?.pathologies.includes(k)} />{v.label}</label>
            ))}
          </div>
        </div>
        <label className="sm:col-span-3"><span className="label">Autres éléments de santé</span><textarea name="conditions" defaultValue={p?.conditions} rows={2} className="input" /></label>
        <label className="sm:col-span-2"><span className="label">Traitements utiles à l&apos;encadrement</span><textarea name="treatments" defaultValue={p?.treatments} rows={2} className="input" placeholder="Bêtabloquants, insuline, anticoagulants…" /></label>
        <label><span className="label">Contre-indications indiquées</span><textarea name="contraindications" defaultValue={p?.contraindications} rows={2} className="input" /></label>
      </fieldset>

      <fieldset className={`${fs} grid gap-3 sm:grid-cols-3`}>
        <legend className={lg}>Niveau de limitation fonctionnelle</legend>
        {LIMITS.map((l) => (
          <label key={l.k}><span className="label">{l.label}</span>
            <select name={l.k} defaultValue={p?.limits[l.k] ?? 0} className="input">{LEVELS.map((x, i) => <option key={i} value={i}>{x}</option>)}</select>
            <span className="mt-1 block text-xs text-slate-500">{l.help}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className={`${fs} grid gap-3 sm:grid-cols-2`}>
        <legend className={lg}>Objectifs et notes</legend>
        <label><span className="label">Objectifs de la personne</span><textarea name="goals" defaultValue={p?.goals} rows={3} className="input" placeholder="Remarcher 30 min sans douleur, reprendre confiance…" /></label>
        <label><span className="label">Notes de l&apos;encadrant</span><textarea name="notes" defaultValue={p?.notes} rows={3} className="input" /></label>
      </fieldset>

      <fieldset className={`${fs} space-y-2`}>
        <legend className={lg}>Consentement (RGPD, article 9)</legend>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consentData" defaultChecked={p?.consentData} className="mt-1" /> La personne a signé le consentement à l&apos;enregistrement de ses données de santé pour son suivi.</label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consentReport" defaultChecked={p?.consentReport} className="mt-1" /> Elle accepte la transmission des comptes rendus à son médecin prescripteur (article D.1172-5 du code de la santé publique).</label>
        <label className="block max-w-sm"><span className="label">Signé par (si représentant légal)</span><input name="consentBy" defaultValue={p?.consentBy} className="input" /></label>
      </fieldset>
    </>
  );
}

/** Bilan : questionnaires et tests (carnet Prescri'forme, guide HAS). */
export function AssessmentFields({ kinds, today }: { kinds: Record<string, string>; today: string }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Bilan</span><select name="kind" className="input">{Object.entries(kinds).filter(([k]) => k !== "PREALABLE").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span className="label">Date</span><input name="date" type="date" defaultValue={today} className="input" /></label>
      </div>
      <fieldset className={fs}>
        <legend className={lg}>Q-AAP+ : un « oui » oriente vers un avis médical avant de commencer</legend>
        <ol className="space-y-2 text-sm">
          {QAAP.map((q, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-[16rem] flex-1">{i + 1}. {q}</span>
              <span className="flex gap-3"><label className="flex min-h-11 items-center gap-1 sm:min-h-0"><input type="radio" name={`q${i}`} value="oui" /> oui</label><label className="flex min-h-11 items-center gap-1 sm:min-h-0"><input type="radio" name={`q${i}`} value="non" /> non</label></span>
            </li>
          ))}
        </ol>
      </fieldset>
      <fieldset className={`${fs} grid gap-3 sm:grid-cols-3`}>
        <legend className={lg}>Activité, motivation, douleur</legend>
        <label><span className="label">Fois 20 min intense par semaine</span><input name="vigorous" inputMode="numeric" className="input" /></label>
        <label><span className="label">Fois 30 min modérée par semaine</span><input name="moderate" inputMode="numeric" className="input" /></label>
        <label><span className="label">Score Ricci et Gagnon</span><input name="ricci" inputMode="numeric" className="input" placeholder="< 16 : inactif" /></label>
        <label className="sm:col-span-2"><span className="label">Stade de motivation</span><select name="stage" className="input"><option value="">Non évalué</option>{STAGES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label><span className="label">Douleur habituelle (0 à 10)</span><input name="pain" inputMode="numeric" className="input" /></label>
      </fieldset>
      <fieldset className={`${fs} grid gap-3 sm:grid-cols-5`}>
        <legend className={lg}>Mesures</legend>
        <label><span className="label">Taille (cm)</span><input name="height" inputMode="decimal" className="input" /></label>
        <label><span className="label">Poids (kg)</span><input name="weight" inputMode="decimal" className="input" /></label>
        <label><span className="label">Tour de taille (cm)</span><input name="waist" inputMode="decimal" className="input" /></label>
        <label><span className="label">FC de repos</span><input name="hrRest" inputMode="numeric" className="input" /></label>
        <label><span className="label">SpO2 (%)</span><input name="spo2" inputMode="numeric" className="input" /></label>
      </fieldset>
      <fieldset className={fs}>
        <legend className={lg}>Tests physiques</legend>
        <ul className="divide-y divide-slate-100">
          {TESTS.map((t) => (
            <li key={t.k} className="grid items-center gap-2 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
              <span><b>{t.label}</b><span className="block text-xs text-slate-500">{t.how}</span></span>
              <label className="flex items-center gap-2"><input name={`t_${t.k}`} inputMode="decimal" className="input" aria-label={`${t.label} (${t.unit})`} /><span className="text-slate-500">{t.unit}</span></label>
              <select name={`f_${t.k}`} className="input" aria-label={`Ressenti, ${t.label}`}><option value="">Ressenti</option><option>Facile</option><option>Moyen</option><option>Difficile</option></select>
            </li>
          ))}
        </ul>
      </fieldset>
      <label className="block"><span className="label">Observations</span><textarea name="comment" rows={3} className="input" /></label>
    </>
  );
}
