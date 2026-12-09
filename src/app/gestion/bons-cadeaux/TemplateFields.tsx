import type { GiftTemplate } from "@prisma/client";

export function TemplateFields({ t, groups }: { t?: GiftTemplate | null; groups: { id: string; name: string }[] }) {
  const sel = (t?.groupIds ?? "").split(",").filter(Boolean);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="sm:col-span-2"><span className="label">Intitulé *</span><input name="title" required defaultValue={t?.title ?? ""} placeholder="Cours d'essai de yoga" className="input" /></label>
      <label><span className="label">Prix (€) *</span><input name="price" required inputMode="decimal" defaultValue={t?.price ?? ""} className="input" /></label>
      <label><span className="label">Pictogramme (boutique)</span><input name="emoji" defaultValue={t?.emoji ?? "🎁"} maxLength={8} className="input text-center" /></label>
      <label className="sm:col-span-2"><span className="label">Description (boutique)</span><input name="description" defaultValue={t?.description ?? ""} placeholder="1 h 15 de pratique, tapis prêté" className="input" /></label>
      <label><span className="label">Séances incluses</span><input name="sessions" type="number" min={1} max={30} defaultValue={t?.sessions ?? 1} className="input" /></label>
      <label><span className="label">Validité (mois)</span><input name="validityMonths" type="number" min={1} max={36} defaultValue={t?.validityMonths ?? 12} className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Réservation</span><select name="mode" defaultValue={t?.mode ?? "COURS"} className="input"><option value="COURS">Le bénéficiaire choisit une séance d&apos;un cours (selon les places)</option><option value="DEMANDE">Il propose ses dates, le bureau fixe le rendez-vous (cours particulier)</option></select></label>
      <label><span className="label">Couleur</span><input name="color" type="color" defaultValue={t?.color ?? "#3f6f5e"} className="input h-10 p-1" /></label>
      <fieldset className="sm:col-span-2"><legend className="label">Cours accessibles (aucun coché = tous)</legend><div className="flex flex-wrap gap-3 text-sm">{groups.map((g) => <label key={g.id} className="flex items-center gap-1.5"><input type="checkbox" name="groupIds" value={g.id} defaultChecked={sel.includes(g.id)} /> {g.name}</label>)}</div></fieldset>
      <input type="hidden" name="position" value={t?.position ?? 0} />
    </div>
  );
}
