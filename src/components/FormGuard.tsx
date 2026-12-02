"use client";
import { useEffect } from "react";

/**
 * Garde-fou pour tous les formulaires de la page :
 * - bouton ou formulaire avec `data-confirm="…"` : demande de confirmation avant l'action (suppressions, annulations, envois groupés) ;
 * - pendant l'envoi, le bouton est désactivé et marqué « en cours » (pas de double clic, pas de double e-mail).
 */
export function FormGuard() {
  useEffect(() => {
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      const btn = e.submitter as HTMLButtonElement | null;
      const msg = btn?.dataset.confirm ?? form.dataset.confirm;
      if (msg && !window.confirm(msg)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (btn && !btn.disabled && !form.dataset.selfPending) {
        setTimeout(() => { btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.dataset.pending = ""; }, 0);
        setTimeout(() => { btn.disabled = false; btn.removeAttribute("aria-busy"); delete btn.dataset.pending; }, 6000);
      }
    };
    window.addEventListener("submit", onSubmit, true);
    return () => window.removeEventListener("submit", onSubmit, true);
  }, []);
  return null;
}
