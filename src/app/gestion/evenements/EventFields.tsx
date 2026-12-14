import type { Event } from "@prisma/client";

const day = (d?: Date) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d) : "");
const hm = (d?: Date) => (d ? new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(d) : "");

export function EventFields({ e }: { e?: Event | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="sm:col-span-2"><span className="label">Type</span><select name="kind" defaultValue={e?.kind ?? "EVENEMENT"} className="input"><option value="EVENEMENT">Événement (stage, fête, Téléthon…)</option><option value="FORUM">Forum des associations : kit de documents</option></select></label>
      <label className="sm:col-span-2"><span className="label">Forum : emplacement du stand</span><input name="stand" defaultValue={e?.stand ?? ""} placeholder="Stand 14, allée des sports" className="input" /></label>
      <label className="sm:col-span-4"><span className="label">Forum : offre du jour (sur le flyer et l&apos;affiche)</span><input name="offer" defaultValue={e?.offer ?? ""} placeholder="Premier cours d'essai offert, 10 % de remise pour toute adhésion sur le stand" className="input" maxLength={200} /></label>
      <label className="sm:col-span-4"><span className="label">Titre *</span><input name="title" required defaultValue={e?.title ?? ""} placeholder="Téléthon 2026 : yoga solidaire" className="input" /></label>
      <label><span className="label">Date *</span><input name="day" type="date" required defaultValue={day(e?.start)} className="input" /></label>
      <label><span className="label">Début *</span><input name="start" type="time" required defaultValue={hm(e?.start) || "10:00"} className="input" /></label>
      <label><span className="label">Fin le</span><input name="endDay" type="date" defaultValue={day(e?.end)} className="input" /></label>
      <label><span className="label">à *</span><input name="end" type="time" required defaultValue={hm(e?.end) || "12:00"} className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Lieu</span><input name="location" defaultValue={e?.location ?? ""} className="input" /></label>
      <label><span className="label">Tarif / participation (€)</span><input name="price" inputMode="decimal" defaultValue={e?.price ?? 0} className="input" /></label>
      <label><span className="label">Places</span><input name="capacity" type="number" defaultValue={e?.capacity ?? ""} className="input" /></label>
      <label><span className="label">Bénévoles recherchés</span><input name="volunteersNeeded" type="number" defaultValue={e?.volunteersNeeded ?? 0} className="input" /></label>
      <label className="sm:col-span-3"><span className="label">Image (lien)</span><input name="imageUrl" defaultValue={e?.imageUrl ?? ""} className="input" /></label>
      <label className="sm:col-span-4"><span className="label">Description</span><textarea name="description" rows={4} defaultValue={e?.description ?? ""} className="input" /></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="publicVisible" defaultChecked={e?.publicVisible ?? true} /> Visible sur le site public</label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="membersVisible" defaultChecked={e?.membersVisible ?? true} /> Dans l&apos;agenda des adhérents (décochez pour une réunion interne du bureau)</label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="openRegistration" defaultChecked={e?.openRegistration ?? true} /> Inscriptions en ligne ouvertes</label>
      {!e && <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" name="announce" defaultChecked /> Annoncer à tous les membres (notification + canal Annonces)</label>}
    </div>
  );
}
