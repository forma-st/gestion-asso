"use client";
import { useActionState } from "react";
import { activate } from "./actions";

export function ActivateForm({ token }: { token: string }) {
  const [err, run, pending] = useActionState(activate.bind(null, token), null);
  return (
    <form action={run} className="space-y-3">
      <label className="block"><span className="label">Mot de passe (10 caractères minimum)</span><input name="password" type="password" required minLength={10} autoComplete="new-password" className="input" /></label>
      <label className="block"><span className="label">Confirmation</span><input name="confirm" type="password" required autoComplete="new-password" className="input" /></label>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "…" : "Activer mon compte"}</button>
    </form>
  );
}
