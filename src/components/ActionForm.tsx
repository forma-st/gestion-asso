"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";

type Res = { ok?: string; error?: string } | null;

/**
 * Formulaire relié à une action serveur : affiche succès / erreur.
 * La saisie est conservée en cas d'erreur (pas de remise à zéro automatique) ; elle n'est vidée après succès que si `reset`.
 */
export function ActionForm({ action, children, submit, className = "space-y-3", reset = false, small = false, confirm, pendingLabel = "Patientez…" }: { action: (s: Res, f: FormData) => Promise<Res>; children: React.ReactNode; submit: string; className?: string; reset?: boolean; small?: boolean; confirm?: string; pendingLabel?: string }) {
  const [state, run, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && reset) ref.current?.reset(); }, [state, reset]);
  return (
    <form ref={ref} data-self-pending="1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => run(fd)); }} className={className}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button className={small ? "btn-secondary py-1.5 text-sm" : "btn-primary"} disabled={pending} data-confirm={confirm}>{pending ? pendingLabel : submit}</button>
        <span aria-live="polite" className="contents">
          {state?.ok && <span className="text-sm font-medium text-emerald-700">✓ {state.ok}</span>}
          {state?.error && <span role="alert" className="text-sm font-medium text-rose-700">{state.error}</span>}
        </span>
      </div>
    </form>
  );
}
