"use client";
import { startTransition, useActionState } from "react";
import { saveDoc, type Res } from "./actions";

type P = { k: string; label: string; type?: string; def?: string };

/** Paramètres d'un document : aperçu PDF dans un nouvel onglet, ou enregistrement dans le registre avec sa visibilité. */
export function DocForm({ id, params, facilities }: { id: string; params: P[]; facilities: { id: string; name: string }[] }) {
  const [state, run, pending] = useActionState<Res, FormData>(saveDoc.bind(null, id), null);
  const preview = (form: HTMLFormElement) => {
    const q = new URLSearchParams();
    for (const p of params) q.set(p.k, String(new FormData(form).get(p.k) ?? ""));
    window.open(`/api/docs/${id}?${q}`, "_blank");
  };
  return (
    <form data-self-pending="1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }} className="mt-3 grid gap-3 sm:grid-cols-2">
      {params.map((p) => (
        <label key={p.k} className={p.type === "textarea" ? "sm:col-span-2" : ""}><span className="label">{p.label}</span>
          {p.type === "textarea" ? <textarea name={p.k} rows={5} defaultValue={p.def} className="input" />
            : p.type === "facility" ? <select name={p.k} className="input">{facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
            : <input name={p.k} type={p.type === "date" ? "date" : p.type === "time" ? "time" : "text"} inputMode={p.type === "number" ? "decimal" : undefined} defaultValue={p.def} className="input" />}
        </label>
      ))}
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
        <button type="button" onClick={(e) => preview(e.currentTarget.form!)} className="btn-secondary">Aperçu PDF</button>
        <label className="text-sm"><span className="label">Enregistrer, visible par</span>
          <select name="visibility" defaultValue="BUREAU" className="input py-1.5"><option value="BUREAU">le bureau seulement</option><option value="INTERVENANTS">les intervenants</option><option value="ADHERENTS">tous les adhérents</option><option value="PUBLIC">le public (site)</option></select></label>
        <button className="btn-primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer dans les documents"}</button>
        <span aria-live="polite" className="text-sm">{state?.ok && <span className="font-medium text-emerald-700">✓ {state.ok}</span>}{state?.error && <span role="alert" className="font-medium text-rose-700">{state.error}</span>}</span>
      </div>
    </form>
  );
}
