"use client";
import { useActionState } from "react";
import { openByCode } from "./actions";

export default function CodePage() {
  const [state, run, pending] = useActionState(openByCode, null);
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <form action={run} className="site-card space-y-4 p-6">
        <h1 className="text-2xl font-semibold">Réserver avec un bon cadeau</h1>
        <p className="text-sm text-[#6b7570]">Recopiez le code imprimé sur votre bon.</p>
        <label className="block"><span className="label">Code du bon</span><input name="code" required autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="CAD-XXXX-XXXX" maxLength={30} className="input text-center font-mono text-lg tracking-widest uppercase" /></label>
        {state?.error && <p role="alert" className="text-sm text-[#b42318]">{state.error}</p>}
        <button className="site-btn w-full" disabled={pending}>{pending ? "…" : "Continuer"}</button>
      </form>
    </main>
  );
}
