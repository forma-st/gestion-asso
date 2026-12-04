"use client";
import { useActionState, useState } from "react";
import { buyGift } from "./actions";

type T = { id: string; title: string; description: string | null; price: number; emoji: string; sessions: number; validityMonths: number; where: string };
const eur = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

export function BuyForm({ templates, helloasso, initial }: { templates: T[]; helloasso: boolean; initial?: string }) {
  const [state, run, pending] = useActionState(buyGift, null);
  const [pick, setPick] = useState(initial && templates.some((t) => t.id === initial) ? initial : templates[0]?.id);
  const [sendTo, setSendTo] = useState("ACHETEUR");
  const t = templates.find((x) => x.id === pick);
  return (
    <form action={run} className="space-y-8">
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <fieldset className="space-y-3">
        <legend className="mb-3 text-xl font-semibold">1. Le cadeau</legend>
        {templates.map((x) => (
          <label key={x.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 bg-white p-4 ${pick === x.id ? "border-[var(--site)]" : "border-[#ece8e1]"}`}>
            <input type="radio" name="templateId" value={x.id} checked={pick === x.id} onChange={() => setPick(x.id)} className="mt-1.5 accent-[var(--site)]" />
            <span aria-hidden className="text-2xl">{x.emoji}</span>
            <span className="min-w-0 flex-1"><b className="block">{x.title}</b><span className="text-sm text-[#6b7570]">{x.description ? `${x.description} · ` : ""}{x.where} · valable {x.validityMonths} mois</span></span>
            <b className="text-lg tabular-nums" style={{ color: "var(--site)" }}>{eur(x.price)}</b>
          </label>
        ))}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-xl font-semibold">2. Pour qui ?</legend>
        <label className="sm:col-span-2"><span className="label">Prénom et nom de la personne gâtée *</span><input name="recipientName" required maxLength={120} className="input" /></label>
        <label className="sm:col-span-2"><span className="label">Petit mot (imprimé sur le bon)</span><textarea name="message" rows={2} maxLength={600} className="input" /></label>
        <div className="space-y-2 text-sm sm:col-span-2">
          <label className="flex items-start gap-2"><input type="radio" name="sendTo" value="ACHETEUR" checked={sendTo === "ACHETEUR"} onChange={() => setSendTo("ACHETEUR")} className="mt-1" /> Je reçois le bon pour l&apos;offrir moi-même (carte à imprimer)</label>
          <label className="flex items-start gap-2"><input type="radio" name="sendTo" value="BENEFICIAIRE" checked={sendTo === "BENEFICIAIRE"} onChange={() => setSendTo("BENEFICIAIRE")} className="mt-1" /> Il part directement par e-mail à la personne gâtée</label>
        </div>
        {sendTo === "BENEFICIAIRE" && <label className="sm:col-span-2"><span className="label">Son e-mail *</span><input name="recipientEmail" type="email" required maxLength={160} className="input" /></label>}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-xl font-semibold">3. Vos coordonnées</legend>
        <label><span className="label">Votre nom *</span><input name="buyerName" required maxLength={120} autoComplete="name" className="input" /></label>
        <label><span className="label">Votre e-mail *</span><input name="buyerEmail" type="email" required maxLength={160} autoComplete="email" className="input" /></label>
        <label><span className="label">Téléphone</span><input name="buyerPhone" type="tel" maxLength={30} autoComplete="tel" className="input" /></label>
      </fieldset>
      <fieldset className="space-y-2 text-sm">
        <legend className="mb-3 text-xl font-semibold">4. Règlement</legend>
        {helloasso && <label className="flex items-start gap-2"><input type="radio" name="pay" value="HELLOASSO" defaultChecked className="mt-1" /> Carte bancaire en ligne (HelloAsso, sans frais pour l&apos;association) : le bon part tout de suite</label>}
        <label className="flex items-start gap-2"><input type="radio" name="pay" value="AUTRE" defaultChecked={!helloasso} className="mt-1" /> Chèque, espèces ou virement : le bon part dès réception</label>
      </fieldset>
      {state?.error && <p role="alert" className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm text-[#b42318]">{state.error}</p>}
      <button className="site-btn w-full py-4 text-lg" disabled={pending || !t}>{pending ? "…" : `Offrir ce bon${t ? ` · ${eur(t.price)}` : ""}`}</button>
    </form>
  );
}
