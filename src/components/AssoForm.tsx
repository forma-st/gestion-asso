"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { fetchRna, saveAsso, type Res } from "@/app/gestion/reglages/actions";
import type { Asso } from "@/lib/association";

/** Fiche de l'association, avec remplissage automatique depuis le RNA / SIREN. */
export function AssoForm({ a, hasLogo }: { a: Asso; hasLogo: boolean }) {
  const [state, run, pending] = useActionState<Res, FormData>(saveAsso, null);
  const [q, setQ] = useState(a.rna || a.siren);
  const [msg, setMsg] = useState("");
  const [busy, go] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const fill = () => go(async () => {
    const r = await fetchRna(q);
    if ("error" in r && r.error) { setMsg(r.error); return; }
    const set = (k: string, v?: string) => { const el = form.current?.elements.namedItem(k) as HTMLInputElement | null; if (el && v) el.value = v; };
    const x = r as unknown as Record<string, string>;
    for (const k of ["name", "siren", "siret", "rna", "address", "postalCode", "city"]) set(k, x[k]);
    setMsg(`✓ Informations publiques récupérées : ${x.name}. Vérifiez puis enregistrez.`);
  });
  const F = ({ k, label, ph, wide, type = "text" }: { k: keyof Asso; label: string; ph?: string; wide?: boolean; type?: string }) => (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}><span className="label">{label}</span><input name={k} type={type} defaultValue={String(a[k] ?? "")} placeholder={ph} className="input" /></label>
  );
  return (
    <form ref={form} action={run} className="space-y-5">
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Retrouver l&apos;association</h2>
        <p className="text-sm text-slate-500">Numéro RNA (W…) ou SIREN : nom, SIRET et adresse sont récupérés depuis les données publiques (data.gouv.fr).</p>
        <div className="flex flex-wrap gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="W123456789 ou 123456789" className="input max-w-xs" /><button type="button" onClick={fill} disabled={busy || !q} className="btn-secondary">{busy ? "Recherche…" : "🔎 Remplir automatiquement"}</button></div>
        {msg && <p className="text-sm text-slate-600">{msg}</p>}
      </section>
      <section className="card grid gap-4 p-5 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Identité</h2>
        <F k="name" label="Nom de l'association *" wide />
        <F k="shortName" label="Nom court (menu, SMS)" />
        <F k="tagline" label="Accroche" ph="Yoga pour tous" />
        <F k="rna" label="N° RNA" ph="W123456789" />
        <F k="siret" label="SIRET" />
        <F k="siren" label="SIREN" />
        <F k="address" label="Adresse du siège" wide />
        <F k="postalCode" label="Code postal" />
        <F k="city" label="Ville" />
        <F k="email" label="E-mail de contact" type="email" />
        <F k="phone" label="Téléphone" />
        <F k="president" label="Président(e)" />
        <F k="treasurer" label="Trésorier(e)" />
        <label className="block sm:col-span-2"><span className="label">Objet (statuts)</span><textarea name="objet" rows={2} defaultValue={a.objet} className="input" /></label>
        <label className="block"><span className="label">Logo (PNG ou JPEG, 600 Ko max.)</span><input type="file" name="logo" accept="image/png,image/jpeg" className="input py-1.5" />{hasLogo && <span className="mt-1 flex items-center gap-2 text-xs">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/api/logo" alt="" className="h-8" /><label><input type="checkbox" name="removeLogo" /> retirer</label></span>}</label>
      </section>
      <section className="card grid gap-4 p-5 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Finances et documents</h2>
        <F k="iban" label="IBAN (virements des adhérents)" />
        <F k="bic" label="BIC" />
        <F k="vatMention" label="Mention TVA sur les factures" wide />
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="hidden" name="taxDeductible__present" value="1" /><input type="checkbox" name="taxDeductible" defaultChecked={a.taxDeductible} className="mt-0.5 h-4 w-4 accent-brand-600" /><span>Association d&apos;intérêt général habilitée à délivrer des <b>reçus fiscaux</b> (dons ouvrant droit à réduction d&apos;impôt)</span></label>
        <F k="helloassoSlug" label="Identifiant HelloAsso de l'association" ph="mon-asso-de-yoga" wide />
      </section>
      <section className="card grid gap-4 p-5 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Règles d&apos;adhésion</h2>
        <F k="familyDiscount" label="Remise famille à partir du 2e membre du foyer (%)" />
        <F k="passSport" label="Montant du Pass'Sport (€)" />
        <label className="block"><span className="label">Document de santé demandé</span><select name="healthRule" defaultValue={a.healthRule} className="input"><option value="QUESTIONNAIRE">Attestation questionnaire de santé (certificat tous les N ans)</option><option value="CERTIFICAT">Certificat médical chaque saison</option><option value="AUCUN">Aucun</option></select></label>
        <F k="healthYears" label="Validité du certificat médical (années)" />
        <label className="block sm:col-span-2"><span className="label">Engagement affiché à l&apos;adhésion (règlement intérieur)</span><textarea name="memberCharter" rows={2} defaultValue={a.memberCharter} className="input" /></label>
      </section>
      <div className="flex flex-wrap items-center gap-3"><button className="btn-primary" disabled={pending}>{pending ? "…" : "Enregistrer"}</button>{state?.ok && <span className="text-sm text-emerald-700">✓ {state.ok}</span>}{state?.error && <span className="text-sm text-rose-700">{state.error}</span>}</div>
    </form>
  );
}
