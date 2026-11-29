"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import type { Client } from "@prisma/client";
import { lookupClient, saveClient, type Res } from "../factures/actions";

const KINDS: Record<string, string> = { PUBLIC: "Collectivité / organisme public (Chorus Pro)", ENTREPRISE: "Entreprise", ASSOCIATION: "Association", PARTICULIER: "Particulier" };

/** Fiche client, avec remplissage depuis l'annuaire public des entreprises (SIREN / SIRET). */
export function ClientForm({ c }: { c?: Client | null }) {
  const [state, run, pending] = useActionState<Res, FormData>(saveClient.bind(null, c?.id ?? null), null);
  const [kind, setKind] = useState(c?.kind ?? "ENTREPRISE");
  const [msg, setMsg] = useState("");
  const [busy, go] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const v = (k: string) => (form.current?.elements.namedItem(k) as HTMLInputElement | null);
  const fill = () => go(async () => {
    const q = v("siret")?.value || v("siren")?.value || "";
    const r = await lookupClient(q);
    if ("error" in r && r.error) { setMsg(r.error); return; }
    const x = r as unknown as Record<string, string>;
    for (const [k, src] of [["name", "name"], ["siren", "siren"], ["address", "address"], ["postalCode", "postalCode"], ["city", "city"]]) { const el = v(k); if (el && x[src] && !el.value) el.value = x[src]; }
    const s = v("siret"); if (s && !s.value && x.siret) s.value = x.siret;
    setMsg(`✓ ${x.name} trouvé dans l'annuaire des entreprises.`);
  });
  const F = ({ k, label, ph, wide, d }: { k: keyof Client; label: string; ph?: string; wide?: boolean; d?: string }) => (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}><span className="label">{label}</span><input name={k} defaultValue={String(c?.[k] ?? d ?? "")} placeholder={ph} className="input" /></label>
  );
  return (
    <form ref={form} action={run} className="grid gap-3 sm:grid-cols-4">
      {F({ k: "name", label: "Nom *", ph: "Mairie de Montreuil-sur-Loir, Centre social…", wide: true })}
      <label className="block sm:col-span-2"><span className="label">Type</span><select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="input">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {F({ k: "siret", label: kind === "PUBLIC" ? "SIRET de la structure destinataire *" : "SIRET" })}
      {F({ k: "siren", label: "SIREN" })}
      <div className="flex items-end sm:col-span-2"><button type="button" onClick={fill} disabled={busy} className="btn-secondary">{busy ? "Recherche…" : "🔎 Remplir depuis l'annuaire"}</button></div>
      {msg && <p className="text-sm text-slate-600 sm:col-span-4">{msg}</p>}
      {F({ k: "address", label: "Adresse", wide: true })}
      {F({ k: "postalCode", label: "Code postal" })}
      {F({ k: "city", label: "Ville" })}
      {F({ k: "contactName", label: "Contact" })}
      {F({ k: "email", label: "E-mail de facturation" })}
      {F({ k: "phone", label: "Téléphone" })}
      {kind === "PUBLIC" ? <>{F({ k: "serviceCode", label: "Code service Chorus Pro", ph: "si exigé par la collectivité" })}{F({ k: "engagementNumber", label: "N° d'engagement", ph: "bon de commande / marché" })}</> : F({ k: "engagementNumber", label: "N° de commande (facultatif)" })}
      <label className="block sm:col-span-4"><span className="label">Notes</span><textarea name="notes" rows={2} defaultValue={c?.notes ?? ""} className="input" /></label>
      {kind === "PUBLIC" && <p className="rounded-lg bg-sky-50 p-2 text-xs text-sky-900 sm:col-span-4">Les factures aux collectivités se déposent sur Chorus Pro (obligatoire depuis 2020). Le SIRET, le code service et le n° d&apos;engagement se trouvent dans l&apos;annuaire des structures publiques de Chorus Pro ou sur le bon de commande de la mairie.</p>}
      <div className="flex items-center gap-3 sm:col-span-4"><button className="btn-primary" disabled={pending}>{pending ? "…" : c ? "Enregistrer" : "Créer le client"}</button>{state?.ok && <span className="text-sm text-emerald-700">✓ {state.ok}</span>}{state?.error && <span className="text-sm text-rose-700">{state.error}</span>}</div>
    </form>
  );
}
