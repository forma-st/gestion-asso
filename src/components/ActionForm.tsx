"use client";
import { useActionState, useEffect, useRef } from "react";

type Res = { ok?: string; error?: string } | null;

/** Formulaire relié à une action serveur : affiche succès / erreur, se vide après succès si demandé. */
export function ActionForm({ action, children, submit, className = "space-y-3", reset = false, small = false }: { action: (s: Res, f: FormData) => Promise<Res>; children: React.ReactNode; submit: string; className?: string; reset?: boolean; small?: boolean }) {
  const [state, run, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && reset) ref.current?.reset(); }, [state, reset]);
  return (
    <form ref={ref} action={run} className={className}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button className={small ? "btn-secondary py-1.5 text-sm" : "btn-primary"} disabled={pending}>{pending ? "…" : submit}</button>
        {state?.ok && <span className="text-sm text-emerald-700">✓ {state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm font-medium text-rose-700">{state.error}</span>}
      </div>
    </form>
  );
}
