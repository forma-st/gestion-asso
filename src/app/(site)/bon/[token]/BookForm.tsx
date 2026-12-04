"use client";
import { useActionState, useState } from "react";
import { bookSession } from "../actions";

type S = { id: string; start: string; group: string; color: string; place: string; with: string; left: number | null };
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...o, timeZone: "Europe/Paris" }).format(new Date(d));

export function BookForm({ token, mode, sessions, defaults }: { token: string; mode: string; sessions: S[]; defaults: { name: string; email: string } }) {
  const [state, run, pending] = useActionState(bookSession.bind(null, token), null);
  const [pick, setPick] = useState<string | null>(null);
  const [group, setGroup] = useState("");
  if (state?.ok) return <p role="status" className="rounded-2xl bg-[#e7f4ee] p-4 text-[#1e6b4b]">✓ {state.ok}</p>;
  const groups = [...new Set(sessions.map((s) => s.group))];
  const shown = sessions.filter((s) => !group || s.group === group);
  return (
    <form action={run} className="space-y-5">
      {mode === "DEMANDE" ? (
        <label className="block"><span className="label">Vos disponibilités *</span><textarea name="wishes" required rows={3} maxLength={800} placeholder="Par ex. le samedi matin, ou en semaine après 18 h…" className="input" /></label>
      ) : sessions.length === 0 ? (
        <div className="space-y-2"><p className="text-sm text-[#6b7570]">Aucune séance avec de la place dans les 6 prochaines semaines. Dites-nous quand vous êtes disponible :</p><textarea name="wishes" required rows={3} maxLength={800} className="input" /></div>
      ) : (
        <div className="space-y-3">
          {groups.length > 1 && <div className="flex flex-wrap gap-2"><button type="button" aria-pressed={!group} onClick={() => setGroup("")} className={`rounded-full px-3 py-1.5 text-sm ${!group ? "bg-[var(--site)] text-white" : "bg-[#f6f4ef]"}`}>Tous les cours</button>{groups.map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={`rounded-full px-3 py-1.5 text-sm ${group === g ? "bg-[var(--site)] text-white" : "bg-[#f6f4ef]"}`}>{g}</button>)}</div>}
          <ul className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {shown.map((s) => (
              <li key={s.id}><label className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 bg-white p-3 ${pick === s.id ? "border-[var(--site)]" : "border-[#ece8e1]"}`}>
                <input type="radio" name="sessionId" value={s.id} checked={pick === s.id} onChange={() => setPick(s.id)} className="accent-[var(--site)]" />
                <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1"><b className="block first-letter:uppercase">{fmt(s.start, { weekday: "long", day: "numeric", month: "long" })} · {fmt(s.start, { hour: "2-digit", minute: "2-digit" })}</b><span className="text-sm text-[#6b7570]">{s.group}{s.place ? ` · ${s.place}` : ""}{s.with ? ` · avec ${s.with}` : ""}</span></span>
                {s.left != null && s.left <= 3 && <span className="text-xs text-[#b45309]">{s.left} place{s.left > 1 ? "s" : ""}</span>}
              </label></li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Votre nom *</span><input name="name" required defaultValue={defaults.name} maxLength={120} autoComplete="name" className="input" /></label>
        <label><span className="label">E-mail</span><input name="email" type="email" defaultValue={defaults.email} maxLength={160} autoComplete="email" className="input" /></label>
        <label><span className="label">Téléphone</span><input name="phone" type="tel" maxLength={30} autoComplete="tel" className="input" /></label>
        <label><span className="label">Une précision ?</span><input name="message" maxLength={600} placeholder="Débutant(e), douleurs au dos…" className="input" /></label>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="health" required className="mt-1" /> Je n&apos;ai pas de contre-indication connue à la pratique du yoga (sinon, j&apos;en parle à l&apos;enseignant(e) avant la séance).</label>
      {state?.error && <p role="alert" className="text-sm text-[#b42318]">{state.error}</p>}
      <button className="site-btn w-full" disabled={pending || (mode !== "DEMANDE" && sessions.length > 0 && !pick)}>{pending ? "…" : mode === "DEMANDE" || !sessions.length ? "Envoyer ma demande" : pick ? "Réserver cette séance" : "Choisissez une séance"}</button>
    </form>
  );
}
