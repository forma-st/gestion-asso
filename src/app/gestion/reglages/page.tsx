import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getAsso, getLogo } from "@/lib/association";
import { date, eur, ROLES } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { AssoForm } from "@/components/AssoForm";
import { ActionForm } from "@/components/ActionForm";
import { Fold } from "@/components/Fold";
import { deleteClosure, inviteStaff, nextSeason, resendInvite, saveClosure, saveFormula, saveSeason, setUserActive, setUserRole, toggleFormula } from "./actions";

export const metadata = { title: "Réglages" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const KINDS: Record<string, string> = { ADHESION: "Adhésion (part fixe)", COTISATION: "Cotisation de cours", CARTE: "Carte de séances", AUTRE: "Autre" };

export default async function Settings() {
  const me = await requireAdmin();
  const [a, logo, seasons, staff] = await Promise.all([
    getAsso(), getLogo(),
    db.season.findMany({ orderBy: { start: "desc" }, include: { formulas: { orderBy: { position: "asc" } }, groups: { select: { id: true, name: true } }, closures: { orderBy: { start: "asc" } } } }),
    db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] } }, orderBy: [{ role: "asc" }, { name: "asc" }] }),
  ]);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="⚙️ Réglages" subtitle="Fiche de l'association, saisons et tarifs, bureau et intervenants." />
      <Fold id="r-asso" title="🏛️ Association" summary={`${a.name}${a.rna ? ` · ${a.rna}` : ""}`} defaultOpen={!a.rna}><div className="p-4"><AssoForm a={a} hasLogo={!!logo} /></div></Fold>

      <Fold id="r-seasons" title="📆 Saisons, tarifs et fermetures" summary={seasons.find((x) => x.current)?.label ?? "aucune saison en cours"} defaultOpen={!seasons.length}>
        <div className="space-y-5 p-4">
          {seasons.map((se) => (
            <Card key={se.id} title={`Saison ${se.label}${se.current ? " · en cours" : ""}`} actions={<form action={nextSeason.bind(null, se.id)}><button className="text-sm text-link-600 hover:underline">Préparer la saison suivante →</button></form>}>
              <div className="space-y-4 p-4">
                <ActionForm action={saveSeason.bind(null, se.id)} submit="Enregistrer la saison" small className="grid items-end gap-2 sm:grid-cols-6">
                  <input name="label" defaultValue={se.label} className="input" aria-label="Nom" />
                  <input name="start" type="date" defaultValue={iso(se.start)} className="input" aria-label="Début" />
                  <input name="end" type="date" defaultValue={iso(se.end)} className="input" aria-label="Fin" />
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="current" defaultChecked={se.current} /> en cours</label>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="openOnline" defaultChecked={se.openOnline} /> adhésions en ligne</label>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="preOpen" defaultChecked={se.preOpen} /> préinscriptions</label>
                </ActionForm>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Tarifs</h3>
                  <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                    {se.formulas.map((f) => (
                      <li key={f.id} className={`px-3 py-2 ${f.active ? "" : "opacity-50"}`}>
                        <details>
                          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm"><b className="flex-1">{f.label}</b><Badge className="bg-slate-100 text-slate-600">{KINDS[f.kind]}</Badge>{f.reduced && <Badge className="bg-sky-100 text-sky-800">réduit</Badge>}<span className="font-semibold tabular-nums">{eur(f.price)}</span><span className="text-xs text-link-600">modifier</span></summary>
                          <div className="mt-2 space-y-2"><FormulaFields action={saveFormula.bind(null, se.id, f.id)} f={f} groups={se.groups} /><form action={toggleFormula.bind(null, f.id)}><button className="text-xs text-slate-500 hover:underline">{f.active ? "Masquer ce tarif" : "Réactiver"}</button></form></div>
                        </details>
                      </li>
                    ))}
                    {!se.formulas.length && <li className="px-3 py-3 text-sm text-slate-400">Aucun tarif.</li>}
                  </ul>
                  <details className="mt-2"><summary className="cursor-pointer text-sm text-link-600">+ Ajouter un tarif</summary><div className="mt-2"><FormulaFields action={saveFormula.bind(null, se.id, null)} groups={se.groups} /></div></details>
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Fermetures (vacances, salle indisponible)</h3>
                  <ul className="mb-2 space-y-1 text-sm">{se.closures.map((c) => <li key={c.id} className="flex items-center gap-2"><span className="flex-1">{c.label} : du {date(c.start)} au {date(c.end)}</span><form action={deleteClosure.bind(null, c.id)}><button className="text-xs text-slate-400 hover:text-rose-600">✕</button></form></li>)}</ul>
                  <ActionForm action={saveClosure.bind(null, se.id)} submit="Ajouter" small reset className="grid items-end gap-2 sm:grid-cols-4"><input name="label" placeholder="Vacances de Noël" className="input" /><input name="start" type="date" className="input" /><input name="end" type="date" className="input" /></ActionForm>
                </div>
              </div>
            </Card>
          ))}
          <details><summary className="cursor-pointer text-sm text-link-600">+ Nouvelle saison</summary>
            <ActionForm action={saveSeason.bind(null, null)} submit="Créer la saison" className="mt-2 grid items-end gap-2 sm:grid-cols-5"><input name="label" placeholder="2026-2027" className="input" /><input name="start" type="date" className="input" /><input name="end" type="date" className="input" /><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="current" defaultChecked /> en cours</label><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="openOnline" defaultChecked /> adhésions en ligne</label></ActionForm>
          </details>
        </div>
      </Fold>

      <Fold id="r-team" title="🧑‍🏫 Bureau et intervenants" summary={`${staff.length} compte(s)`}>
        <div className="space-y-4 p-4">
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {staff.map((u) => (
              <li key={u.id} className={`flex flex-wrap items-center gap-3 px-3 py-2 text-sm ${u.active ? "" : "opacity-50"}`}>
                <div className="min-w-0 flex-1"><div className="font-medium">{u.name}{u.boardRole ? ` · ${u.boardRole}` : ""}</div><div className="text-xs text-slate-500">{u.email}{u.passwordHash ? "" : " · invitation en attente"}</div></div>
                <Badge className={u.role === "ADMIN" ? "bg-brand-50 text-brand-700" : "bg-emerald-100 text-emerald-700"}>{ROLES[u.role]}</Badge>
                {u.id !== me.id && <>
                  <form action={setUserRole.bind(null, u.id, u.role === "ADMIN" ? "INTERVENANT" : "ADMIN")}><button className="text-xs text-link-600 hover:underline">{u.role === "ADMIN" ? "→ intervenant" : "→ bureau"}</button></form>
                  {!u.passwordHash && <form action={resendInvite.bind(null, u.id)}><button className="text-xs text-link-600 hover:underline">Renvoyer l&apos;invitation</button></form>}
                  <form action={setUserActive.bind(null, u.id, !u.active)}><button className="text-xs text-slate-500 hover:underline">{u.active ? "Désactiver" : "Réactiver"}</button></form>
                </>}
              </li>
            ))}
          </ul>
          <ActionForm action={inviteStaff} submit="Inviter" reset className="grid items-end gap-2 sm:grid-cols-5">
            <input name="name" placeholder="Prénom Nom" className="input" /><input name="email" type="email" placeholder="E-mail" className="input" />
            <select name="role" className="input"><option value="INTERVENANT">Intervenant(e)</option><option value="ADMIN">Bureau</option></select>
            <input name="boardRole" placeholder="Fonction (Trésorière…)" className="input" />
          </ActionForm>
          <p className="text-xs text-slate-500">L&apos;invité reçoit un lien pour choisir son mot de passe. Les intervenants voient leurs groupes, le pointage, les messages et les documents ; le bureau voit tout.</p>
        </div>
      </Fold>
    </div>
  );
}

function FormulaFields({ action, f, groups }: { action: Parameters<typeof ActionForm>[0]["action"]; f?: { label: string; price: number; description: string | null; kind: string; reduced: boolean; groupIds: string; maxGroups: number; publicVisible: boolean }; groups: { id: string; name: string }[] }) {
  const g = (f?.groupIds ?? "").split(",");
  return (
    <ActionForm action={action} submit="Enregistrer le tarif" small className="grid items-end gap-2 sm:grid-cols-6">
      <input name="label" defaultValue={f?.label} placeholder="Cotisation annuelle 1 cours / semaine" className="input sm:col-span-3" />
      <input name="price" inputMode="decimal" defaultValue={f?.price} placeholder="Prix €" className="input" />
      <select name="kind" defaultValue={f?.kind ?? "COTISATION"} className="input sm:col-span-2">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input name="description" defaultValue={f?.description ?? ""} placeholder="Détail affiché aux adhérents" className="input sm:col-span-4" />
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="reduced" defaultChecked={f?.reduced} /> tarif réduit</label>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="publicVisible" defaultChecked={f?.publicVisible ?? true} /> visible en ligne</label>
      {groups.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs sm:col-span-5"><span className="text-slate-500">Cours inclus (aucun = au choix) :</span>{groups.map((x) => <label key={x.id} className="flex items-center gap-1"><input type="checkbox" name="groupIds" value={x.id} defaultChecked={g.includes(x.id)} />{x.name}</label>)}</div>}
      <label className="flex items-center gap-1 text-xs">Cours au choix <input name="maxGroups" type="number" min={0} defaultValue={f?.maxGroups ?? 1} className="input w-14 py-1" /></label>
    </ActionForm>
  );
}
