"use client";
import { useActionState } from "react";
import { activate } from "./actions";

export function ActivateForm({ token }: { token: string }) {
  const [err, run, pending] = useActionState(activate.bind(null, token), null);
  if (err === "OK_2FA") return <div role="status" className="space-y-3 text-sm"><p className="rounded-lg bg-emerald-50 p-3 text-emerald-800">Mot de passe enregistré. Votre compte est protégé par la vérification en deux étapes : connectez-vous avec ce mot de passe puis votre code.</p><a href="/connexion" className="btn-primary w-full">Se connecter</a></div>;
  return (
    <form action={run} className="space-y-3">
      <label className="block"><span className="label">Mot de passe (10 caractères minimum)</span><input name="password" type="password" required minLength={10} autoComplete="new-password" className="input" /></label>
      <label className="block"><span className="label">Confirmation</span><input name="confirm" type="password" required autoComplete="new-password" className="input" /></label>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer le mot de passe"}</button>
    </form>
  );
}
