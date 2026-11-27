import type { Member } from "@prisma/client";

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** Champs de la fiche adhérent (bureau et formulaire public). */
export function MemberFields({ m, households, publicForm = false }: { m?: Partial<Member> | null; households?: { id: string; name: string }[]; publicForm?: boolean }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Prénom *</span><input name="firstName" required defaultValue={m?.firstName ?? ""} className="input" autoComplete="given-name" /></label>
        <label><span className="label">Nom *</span><input name="lastName" required defaultValue={m?.lastName ?? ""} className="input" autoComplete="family-name" /></label>
        <label><span className="label">E-mail{publicForm ? " *" : ""}</span><input name="email" type="email" required={publicForm} defaultValue={m?.email ?? ""} className="input" autoComplete="email" /></label>
        <label><span className="label">Téléphone</span><input name="phone" type="tel" defaultValue={m?.phone ?? ""} className="input" autoComplete="tel" /></label>
        <label><span className="label">Date de naissance</span><input name="birthDate" type="date" defaultValue={iso(m?.birthDate)} className="input" /></label>
        <label><span className="label">Genre</span><select name="gender" defaultValue={m?.gender ?? ""} className="input"><option value="">—</option><option value="F">Femme</option><option value="H">Homme</option><option value="X">Autre / ne souhaite pas répondre</option></select></label>
        <label className="sm:col-span-2"><span className="label">Adresse</span><input name="address" defaultValue={m?.address ?? ""} className="input" autoComplete="street-address" /></label>
        <label><span className="label">Code postal</span><input name="postalCode" defaultValue={m?.postalCode ?? ""} className="input" autoComplete="postal-code" /></label>
        <label><span className="label">Ville</span><input name="city" defaultValue={m?.city ?? ""} className="input" autoComplete="address-level2" /></label>
      </div>
      <details open={!!(m?.emergencyName || m?.guardianName) || publicForm} className="rounded-xl bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold">🚑 Personne à prévenir · responsable légal (mineur)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label><span className="label">Personne à prévenir</span><input name="emergencyName" defaultValue={m?.emergencyName ?? ""} className="input" /></label>
          <label><span className="label">Son téléphone</span><input name="emergencyPhone" type="tel" defaultValue={m?.emergencyPhone ?? ""} className="input" /></label>
          <label><span className="label">Responsable légal</span><input name="guardianName" defaultValue={m?.guardianName ?? ""} className="input" /></label>
          <label><span className="label">Son téléphone</span><input name="guardianPhone" type="tel" defaultValue={m?.guardianPhone ?? ""} className="input" /></label>
        </div>
      </details>
      {!publicForm && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Certificat / attestation santé du</span><input name="healthDocAt" type="date" defaultValue={iso(m?.healthDocAt)} className="input" /></label>
          <label><span className="label">Joindre le document (PDF, photo)</span><input name="healthFile" type="file" accept="application/pdf,image/*" className="input" /></label>
          {households && <label><span className="label">Même foyer que (tarif famille)</span><select name="householdOf" defaultValue="" className="input"><option value="">—</option>{households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>}
          <label><span className="label">Étiquettes (séparées par des virgules)</span><input name="tags" defaultValue={m?.tags ?? ""} placeholder="bénévole, Téléthon, débutant" className="input" /></label>
          <label className="sm:col-span-2"><span className="label">Notes internes (bureau)</span><textarea name="notes" rows={2} defaultValue={m?.notes ?? ""} className="input" /></label>
        </div>
      )}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="imageConsent" defaultChecked={m?.imageConsent ?? false} className="mt-1" /> J&apos;autorise l&apos;association à utiliser des photos où j&apos;apparais (site, réseaux, affiches).</label>
    </div>
  );
}
