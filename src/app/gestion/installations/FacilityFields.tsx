import type { Facility } from "@prisma/client";

export function FacilityFields({ f }: { f?: Facility | null }) {
  const I = ({ k, label, ph, wide }: { k: keyof Facility; label: string; ph?: string; wide?: boolean }) => (
    <label className={wide ? "sm:col-span-2" : ""}><span className="label">{label}</span><input name={k} defaultValue={(f?.[k] as string | number | null) ?? ""} placeholder={ph} className="input" /></label>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <I k="name" label="Nom *" ph="Salle polyvalente Jean Moulin" />
      <I k="owner" label="Propriétaire / gestionnaire" ph="Mairie de …" />
      <I k="address" label="Adresse" />
      <I k="city" label="Ville" />
      <I k="contactName" label="Contact (service des sports…)" />
      <I k="contactPhone" label="Téléphone du contact" />
      <I k="contactEmail" label="E-mail du contact" />
      <I k="capacity" label="Capacité (personnes)" />
      <label className="sm:col-span-2"><span className="label">Accès (code, clés, horaires d&apos;ouverture, matériel sur place)</span><textarea name="access" rows={2} defaultValue={f?.access ?? ""} className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Notes</span><textarea name="notes" rows={2} defaultValue={f?.notes ?? ""} className="input" /></label>
    </div>
  );
}
