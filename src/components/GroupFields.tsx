import type { Group } from "@prisma/client";
import { WEEKDAYS } from "@/lib/format";

/** Champs d'un cours / créneau hebdomadaire. */
export function GroupFields({ g, seasons, staff, facilities, seasonId, apa }: { g?: Group | null; seasons: { id: string; label: string }[]; staff: { id: string; name: string }[]; facilities: { id: string; name: string }[]; seasonId?: string; apa?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="sm:col-span-2"><span className="label">Nom du cours *</span><input name="name" required defaultValue={g?.name ?? ""} placeholder="Yoga du mercredi soir" className="input" /></label>
      <label><span className="label">Saison</span><select name="seasonId" defaultValue={g?.seasonId ?? seasonId} className="input">{seasons.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label><span className="label">Jour *</span><select name="weekday" defaultValue={g?.weekday ?? 3} className="input">{WEEKDAYS.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></label>
      <label><span className="label">Début *</span><input name="startTime" type="time" required defaultValue={g?.startTime ?? "18:30"} className="input" /></label>
      <label><span className="label">Fin *</span><input name="endTime" type="time" required defaultValue={g?.endTime ?? "19:45"} className="input" /></label>
      <label><span className="label">Activité</span><input name="activity" defaultValue={g?.activity ?? "Yoga"} placeholder="Hatha, Vinyasa, Yin, Yoga doux…" className="input" /></label>
      <label><span className="label">Niveau / public</span><input name="level" defaultValue={g?.level ?? ""} placeholder="Tous niveaux, débutants, seniors…" className="input" /></label>
      <label><span className="label">Places</span><input name="capacity" type="number" min={1} defaultValue={g?.capacity ?? ""} className="input" /></label>
      <label><span className="label">Intervenant(e)</span><select name="intervenantId" defaultValue={g?.intervenantId ?? ""} className="input"><option value="">—</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label><span className="label">Lieu</span><select name="facilityId" defaultValue={g?.facilityId ?? ""} className="input"><option value="">—</option>{facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label><span className="label">Couleur</span><input name="color" type="color" defaultValue={g?.color ?? "#3f6f5e"} className="input h-10 p-1" /></label>
      <label className="sm:col-span-3"><span className="label">Description (site internet)</span><textarea name="description" rows={2} defaultValue={g?.description ?? ""} className="input" /></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="publicVisible" defaultChecked={g?.publicVisible ?? !apa} /> Afficher sur le site (planning public, adhésion en ligne)</label>
      {(apa || g?.apa) && <input type="hidden" name="apa" value="1" />}
    </div>
  );
}
