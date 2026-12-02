"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Logo } from "@/components/Logo";
import { requestReset, type Res } from "./actions";

export default function ForgotPassword() {
  const [state, action, pending] = useActionState<Res, FormData>(requestReset, null);
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form action={action} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <Logo className="mb-4 h-11" />
          <h1 className="text-xl">Mot de passe oublié</h1>
          <p className="mt-1 text-sm text-slate-600">Indiquez l&apos;e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        </div>
        {state?.ok ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{state.ok}</p> : <>
          <label className="block"><span className="label">E-mail</span><input name="email" type="email" required autoComplete="username" className="input" /></label>
          {state?.error && <p role="alert" className="text-sm font-medium text-rose-700">{state.error}</p>}
          <button className="btn-primary w-full" disabled={pending}>{pending ? "Envoi…" : "Recevoir le lien"}</button>
        </>}
        <p className="text-center text-sm"><Link href="/connexion" className="font-semibold text-link-600 hover:underline">Retour à la connexion</Link></p>
      </form>
    </div>
  );
}
