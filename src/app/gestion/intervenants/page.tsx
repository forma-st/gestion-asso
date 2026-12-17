import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { date } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addCredential, deleteCredential } from "./actions";
import { CREDENTIALS } from "./kinds";

export const metadata = { title: "Intervenants" };

/** Diplômes, adhésion IFY, assurance et formations : ce qui est à jour, ce qui manque, ce qui expire. */
export default async function Intervenants() {
  const u = await requireStaff();
  const people = await db.user.findMany({
    where: u.role === "ADMIN" ? { role: { in: ["ADMIN", "INTERVENANT"] }, OR: [{ role: "INTERVENANT" }, { teaches: true }, { credentials: { some: {} } }, { id: u.id }] } : { id: u.id },
    orderBy: { name: "asc" },
    include: { credentials: { orderBy: [{ kind: "asc" }, { issuedAt: "desc" }] }, groupsLed: { where: { active: true }, select: { name: true } } },
  });
  const now = Date.now(), soon = now + 45 * 864e5;
  const state = (c: { expiresAt: Date | null }) => !c.expiresAt ? null : +c.expiresAt < now ? "expiré" : +c.expiresAt < soon ? "à renouveler" : null;
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={u.role === "ADMIN" ? "Intervenants" : "Mes diplômes et justificatifs"} subtitle="Diplômes, adhésion IFY, assurance, certificat médical et formations. Ce qui expire est signalé 45 jours avant ; les échéances IFY de la saison sont dans le Secrétariat." />
      {people.map((p) => {
        const missing = Object.entries(CREDENTIALS).filter(([k, d]) => d.required && !p.credentials.some((c) => c.kind === k && state(c) !== "expiré"));
        return (
          <Card key={p.id} title={p.name}>
            <p className="-mt-1 mb-3 text-xs text-slate-500">{[...new Set(p.groupsLed.map((g) => g.name))].join(", ") || (p.role === "ADMIN" ? "Bureau" : "Aucun cours")}</p>
            {missing.length > 0 && <p className="mb-3 text-sm text-amber-800">À fournir : {missing.map(([, d]) => d.label.charAt(0).toLowerCase() + d.label.slice(1)).join(", ")}.</p>}
            {p.credentials.length ? (
              <ul className="divide-y divide-slate-100">
                {p.credentials.map((c) => { const st = state(c); return (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                    <span className="min-w-[14rem] flex-1"><b>{c.title}</b>{c.number && <span className="text-slate-500">, n° {c.number}</span>}<span className="block text-xs text-slate-500">{[CREDENTIALS[c.kind]?.label !== c.title && CREDENTIALS[c.kind]?.label, c.issuedAt && `obtenu le ${date(c.issuedAt)}`, c.expiresAt && `valable jusqu'au ${date(c.expiresAt)}`, c.amount != null && `${c.amount} €`, c.notes].filter(Boolean).join(", ")}</span></span>
                    {st && <Badge className={st === "expiré" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}>{st}</Badge>}
                    {c.fileUrl && <a href={`/api/fichiers/prive/justificatif/${c.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-xs font-semibold text-link-600 hover:underline sm:min-h-0">Voir</a>}
                    <form action={deleteCredential.bind(null, c.id)}><button className="inline-flex min-h-11 items-center text-xs text-slate-500 hover:text-rose-700 sm:min-h-0" data-confirm={`Supprimer « ${c.title} » ?`}>Supprimer</button></form>
                  </li>); })}
              </ul>
            ) : <p className="text-sm text-slate-500">Aucun justificatif enregistré.</p>}
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700 sm:min-h-8">Ajouter un justificatif</summary>
              <ActionForm action={addCredential.bind(null, p.id)} submit="Ajouter" reset className="mt-2 grid gap-3 sm:grid-cols-3">
                <label className="sm:col-span-2"><span className="label">Type</span><select name="kind" className="input">{Object.entries(CREDENTIALS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></label>
                <label><span className="label">Numéro (adhérent IFY, carte…)</span><input name="number" className="input" /></label>
                <label className="sm:col-span-3"><span className="label">Intitulé précis (facultatif)</span><input name="title" className="input" placeholder="Diplôme IFY, formation de Viniyoga, 2019" /></label>
                <label><span className="label">Obtenu le</span><input name="issuedAt" type="date" className="input" /></label>
                <label><span className="label">Valable jusqu&apos;au</span><input name="expiresAt" type="date" className="input" /></label>
                <label><span className="label">Montant payé (€)</span><input name="amount" inputMode="decimal" className="input" /></label>
                <label className="sm:col-span-2"><span className="label">Copie (photo, PDF)</span><input name="file" type="file" accept="image/*,application/pdf" className="input" /></label>
                <label><span className="label">Note</span><input name="notes" className="input" /></label>
              </ActionForm>
            </details>
          </Card>
        );
      })}
    </div>
  );
}
