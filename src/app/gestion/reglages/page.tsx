import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { BOARD_ROLES, getAsso, getLogo } from "@/lib/association";
import { date, eur, ROLES } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { AssoForm } from "@/components/AssoForm";
import { updateAccount } from "./comptes/actions";
import { ActionForm } from "@/components/ActionForm";
import { Fold } from "@/components/Fold";
import { setBoardRole, deleteClosure, inviteStaff, nextSeason, resendInvite, saveClosure, saveFormula, saveSeason, setUserActive, setUserRole, toggleFormula } from "./actions";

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
      <PageHeader title="Réglages" subtitle="Fiche de l'association, saisons et tarifs, bureau et intervenants." />
      <Fold id="r-asso" title="Association" summary={`${a.name}${a.rna ? `, ${a.rna}` : ""}`} defaultOpen={!a.rna}><div className="p-4"><AssoForm a={a} hasLogo={!!logo} /></div></Fold>

      <Fold id="r-seasons" title="Saisons, tarifs et fermetures" summary={seasons.find((x) => x.current)?.label ?? "aucune saison en cours"} defaultOpen={!seasons.length}>
        <div className="space-y-5 p-4">
          {seasons.map((se) => (
            <Card key={se.id} title={`Saison ${se.label}${se.current ? ", en cours" : ""}`} actions={<form action={nextSeason.bind(null, se.id)}><button data-confirm="Préparer la saison suivante (copie des cours et des tarifs) ?" className="text-sm text-link-600 hover:underline">Préparer la saison suivante</button></form>}>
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
                          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm"><b className="flex-1">{f.label}</b><Badge className="bg-slate-100 text-slate-600">{f.kind === "CARTE" ? `Carte de ${f.sessions} séances` : KINDS[f.kind]}</Badge>{f.reduced && <Badge className="bg-sky-100 text-sky-800">réduit</Badge>}<span className="font-semibold tabular-nums">{eur(f.price)}</span><span className="text-xs text-link-600">modifier</span></summary>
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
                  <ul className="mb-2 space-y-1 text-sm">{se.closures.map((c) => <li key={c.id} className="flex items-center gap-2"><span className="flex-1">{c.label} : du {date(c.start)} au {date(c.end)}</span><form action={deleteClosure.bind(null, c.id)}><button data-confirm="Supprimer cette fermeture ? Les séances déjà annulées ne seront pas rétablies automatiquement." className="text-xs text-slate-400 hover:text-rose-600">✕</button></form></li>)}</ul>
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

      <Link href="/gestion/reglages/comptes" className="card flex flex-wrap items-center justify-between gap-3 p-4 hover:shadow-md">
        <span><b>Comptes et mots de passe</b><span className="block text-sm text-slate-600">Tous les accès, site adhérent et gestion : nouveau mot de passe, invitation, double authentification, déconnexion, désactivation.</span></span>
        <span className="btn-secondary">Gérer les comptes</span>
      </Link>

      <Fold id="r-team" title="Bureau et intervenants" summary={`${staff.length} compte(s)`}>
        <div className="space-y-4 p-4">
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {staff.map((u) => (
              <li key={u.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 text-sm ${u.active ? "" : "opacity-50"}`}>
                <div className="min-w-[12rem] flex-1 basis-56"><div className="font-medium">{u.name}{u.id === me.id ? " (vous)" : ""}</div><div className="text-xs text-slate-500">{u.email}{u.passwordHash ? "" : ", invitation en attente"}</div></div>
                <ActionForm action={setBoardRole.bind(null, u.id)} submit="Changer" small className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`fn-${u.id}`}>Fonction au bureau de {u.name}</label>
                  <input id={`fn-${u.id}`} name="boardRole" list="fonctions" defaultValue={u.boardRole ?? ""} placeholder="Fonction au bureau" className="input w-48 py-1.5" />
                </ActionForm>
                <Badge className={u.role === "ADMIN" ? "bg-brand-50 text-brand-700" : "bg-emerald-100 text-emerald-700"} >{u.role === "ADMIN" ? (u.teaches ? "Bureau et intervenant" : "Accès administrateur") : "Accès intervenant"}</Badge>
                {u.id !== me.id && <>
                  <form action={setUserRole.bind(null, u.id, u.role === "ADMIN" ? "INTERVENANT" : "ADMIN")}><button data-confirm={u.role === "ADMIN" ? `Retirer l'accès administrateur à ${u.name} ? Cette personne sera déconnectée.` : `Donner l'accès administrateur (tout voir et tout modifier) à ${u.name} ?`} className="text-xs text-link-600 hover:underline">{u.role === "ADMIN" ? "Passer en accès intervenant" : "Donner l'accès administrateur"}</button></form>
                  {!u.passwordHash && <form action={resendInvite.bind(null, u.id)}><button className="text-xs text-link-600 hover:underline">Renvoyer l&apos;invitation</button></form>}
                  <form action={setUserActive.bind(null, u.id, !u.active)}><button data-confirm={u.active ? `Désactiver le compte de ${u.name} ? Cette personne ne pourra plus se connecter.` : `Réactiver le compte de ${u.name} ?`} className="text-xs text-slate-500 hover:underline">{u.active ? "Désactiver" : "Réactiver"}</button></form>
                </>}
                <details className="basis-full">
                  <summary className="cursor-pointer text-xs text-link-600">Modifier nom, e-mail, téléphone{u.role === "ADMIN" ? ", cours" : ""}</summary>
                  <ActionForm action={updateAccount.bind(null, u.id)} submit="Enregistrer" small className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
                    <label><span className="label">Prénom et nom</span><input name="name" defaultValue={u.name} required className="input" /></label>
                    <label><span className="label">E-mail de connexion</span><input name="email" type="email" defaultValue={u.email} required className="input" /></label>
                    <label><span className="label">Téléphone</span><input name="phone" defaultValue={u.phone ?? ""} className="input" /></label>
                    <input type="hidden" name="role" value={u.role} />
                    {u.role === "ADMIN" && <><input type="hidden" name="teachesField" value="1" /><label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="teaches" defaultChecked={u.teaches} /> Donne aussi des cours (espace intervenant en plus du bureau)</label></>}
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
          <datalist id="fonctions">{BOARD_ROLES.map((r) => <option key={r} value={r} />)}</datalist>
          <h3 className="text-sm font-semibold">Inviter quelqu&apos;un</h3>
          <ActionForm action={inviteStaff} submit="Inviter" reset className="grid items-end gap-2 sm:grid-cols-4">
            <label><span className="label">Prénom et nom</span><input name="name" className="input" /></label>
            <label><span className="label">E-mail</span><input name="email" type="email" className="input" /></label>
            <label><span className="label">Accès</span><select name="role" className="input"><option value="INTERVENANT">Intervenant (ses cours)</option><option value="ADMIN">Administrateur (tout)</option><option value="ADMIN_COURS">Bureau et intervenant (tout, plus ses cours)</option></select></label>
            <label><span className="label">Fonction au bureau</span><input name="boardRole" list="fonctions" placeholder="facultatif" className="input" /></label>
          </ActionForm>
          <p className="text-xs text-slate-500">Deux choses distinctes : l&apos;<b>accès</b> (administrateur : tout ; intervenant : ses cours, le pointage, les messages, les documents) et la <b>fonction</b> au bureau (présidente, trésorier…), qui apparaît sur les documents. Le président et le trésorier signent automatiquement les attestations et les reçus. L&apos;invité reçoit un lien pour choisir son mot de passe.</p>
        </div>
      </Fold>
    </div>
  );
}

function FormulaFields({ action, f, groups }: { action: Parameters<typeof ActionForm>[0]["action"]; f?: { label: string; price: number; description: string | null; kind: string; reduced: boolean; groupIds: string; maxGroups: number; sessions?: number; publicVisible: boolean }; groups: { id: string; name: string }[] }) {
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
      <label className="flex items-center gap-1 text-xs" title="Pour une carte de séances : nombre de séances décomptées au pointage">Séances (carte) <input name="sessions" type="number" min={1} max={200} defaultValue={f?.sessions ?? 10} className="input w-16 py-1" /></label>
      <label className="flex items-center gap-1 text-xs">Cours au choix <input name="maxGroups" type="number" min={0} defaultValue={f?.maxGroups ?? 1} className="input w-14 py-1" /></label>
    </ActionForm>
  );
}
