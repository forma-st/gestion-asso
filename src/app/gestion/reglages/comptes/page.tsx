import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { Back, Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { createAccount, resetTwoFactor, sendReset, setActive, signOutEverywhere, updateAccount } from "./actions";

export const metadata = { title: "Comptes et mots de passe" };

const ROLE: Record<string, { label: string; color: string }> = {
  ADMIN: { label: "Bureau", color: "bg-brand-50 text-brand-700" },
  INTERVENANT: { label: "Intervenant", color: "bg-emerald-100 text-emerald-700" },
  ADHERENT: { label: "Adhérent (site)", color: "bg-slate-100 text-slate-700" },
};
const btn = "min-h-11 text-xs text-link-600 hover:underline sm:min-h-0";

export default async function Comptes({ searchParams }: { searchParams: Promise<{ q?: string; r?: string; e?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const q = sp.q?.trim();
  const where = {
    ...(sp.r && ROLE[sp.r] ? { role: sp.r } : {}),
    ...(sp.e === "off" ? { active: false } : sp.e === "attente" ? { passwordHash: null, active: true } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
  const [users, counts, fails] = await Promise.all([
    db.user.findMany({ where, orderBy: [{ role: "asc" }, { name: "asc" }], take: 200, select: { id: true, name: true, email: true, phone: true, role: true, teaches: true, active: true, passwordHash: true, totpEnabled: true, lastLoginAt: true, inviteExpires: true, member: { select: { id: true } } } }),
    db.user.groupBy({ by: ["role"], _count: true }),
    // échecs de connexion des 7 derniers jours : compte peut-être bloqué ou mot de passe oublié
    db.loginEvent.groupBy({ by: ["userId"], where: { success: false, userId: { not: null }, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } }, _count: true }),
  ]);
  const failed = new Map(fails.map((f) => [f.userId!, f._count]));
  const n = (r: string) => counts.find((c) => c.role === r)?._count ?? 0;

  return (
    <div className="max-w-5xl space-y-6">
      <Back href="/gestion/reglages">Réglages</Back>
      <PageHeader title="Comptes et mots de passe" subtitle={`Tous les accès, au site adhérent comme à l'espace de gestion : ${n("ADMIN")} au bureau, ${n("INTERVENANT")} intervenant(s), ${n("ADHERENT")} adhérent(s).`} />

      <form className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1"><span className="label">Rechercher</span><input name="q" defaultValue={q} placeholder="Nom ou e-mail" className="input" /></label>
        <label><span className="label">Accès</span><select name="r" defaultValue={sp.r ?? ""} className="input"><option value="">Tous</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label><span className="label">État</span><select name="e" defaultValue={sp.e ?? ""} className="input"><option value="">Tous</option><option value="attente">Invitation en attente</option><option value="off">Désactivés</option></select></label>
        <button className="btn-secondary">Filtrer</button>
      </form>

      <Card title={`Comptes (${users.length}${users.length === 200 ? ", affinez la recherche" : ""})`}>
        {users.length ? (
          <ul className="divide-y divide-slate-100">
            {users.map((u) => { const self = u.id === me.id; const f = failed.get(u.id); return (
              <li key={u.id} className={u.active ? "" : "opacity-60"}>
                <details className="group py-3">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="min-w-[12rem] flex-1"><b>{u.name}</b>{self && " (vous)"}<span className="block text-xs text-slate-500">{u.email}</span></span>
                    <Badge className={ROLE[u.role]?.color ?? ""}>{ROLE[u.role]?.label ?? u.role}{u.role === "ADMIN" && u.teaches ? " et intervenant" : ""}</Badge>
                    {!u.active ? <Badge className="bg-rose-100 text-rose-700">désactivé</Badge>
                      : !u.passwordHash ? <Badge className="bg-amber-100 text-amber-800">invitation en attente</Badge> : null}
                    {u.totpEnabled && <Badge className="bg-sky-100 text-sky-800">double authentification</Badge>}
                    {f && <Badge className="bg-amber-100 text-amber-800">{f} échec(s) de connexion</Badge>}
                    <span className="w-36 text-right text-xs text-slate-500">{u.lastLoginAt ? `vu le ${dateTime(u.lastLoginAt)}` : "jamais connecté"}</span>
                  </summary>
                  <div className="mt-3 grid gap-4 rounded-xl bg-slate-50 p-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
                    <ActionForm action={updateAccount.bind(null, u.id)} submit="Enregistrer" small className="grid gap-2 sm:grid-cols-2">
                      <label><span className="label">Nom</span><input name="name" defaultValue={u.name} className="input" /></label>
                      <label><span className="label">E-mail de connexion</span><input name="email" type="email" defaultValue={u.email} className="input" /></label>
                      <label><span className="label">Téléphone</span><input name="phone" defaultValue={u.phone ?? ""} className="input" /></label>
                      <label><span className="label">Accès</span><select name="role" defaultValue={u.role} disabled={self} className="input">{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>{self && <input type="hidden" name="role" value={u.role} />}</label>
                      <input type="hidden" name="teachesField" value="1" />
                      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="teaches" defaultChecked={u.teaches} /> Donne aussi des cours : espace intervenant en plus de l&apos;accès Bureau (menu « Mes cours », liste des intervenants)</label>
                    </ActionForm>
                    <div className="flex flex-col items-start gap-2 text-sm">
                      <span className="label">Mot de passe et sécurité</span>
                      <form action={sendReset.bind(null, u.id)}><button className={btn} data-confirm={u.passwordHash ? `Envoyer à ${u.email} un lien pour choisir un nouveau mot de passe ?` : `Renvoyer l'invitation à ${u.email} ?`}>{u.passwordHash ? "Envoyer un lien de nouveau mot de passe" : "Renvoyer l'invitation"}</button></form>
                      {u.passwordHash && <form action={signOutEverywhere.bind(null, u.id)}><button className={btn} data-confirm={`Déconnecter ${u.name} de tous ses appareils ?`}>Déconnecter de tous les appareils</button></form>}
                      {u.totpEnabled && !self && <form action={resetTwoFactor.bind(null, u.id)}><button className={btn} data-confirm={`Retirer la double authentification de ${u.name} (téléphone perdu) ? Le compte ne sera plus protégé que par le mot de passe jusqu'à sa réactivation.`}>Retirer la double authentification</button></form>}
                      {u.member && <Link href={`/gestion/adherents/${u.member.id}`} className={btn}>Fiche adhérent</Link>}
                      {!self && <form action={setActive.bind(null, u.id, !u.active)}><button className="min-h-11 text-xs text-slate-500 hover:underline sm:min-h-0" data-confirm={u.active ? `Désactiver le compte de ${u.name} ? La personne ne pourra plus se connecter.` : `Réactiver le compte de ${u.name} ?`}>{u.active ? "Désactiver le compte" : "Réactiver le compte"}</button></form>}
                    </div>
                  </div>
                </details>
              </li>); })}
          </ul>
        ) : <Empty>Aucun compte ne correspond.</Empty>}
      </Card>

      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">Créer un compte</summary>
        <p className="mt-2 text-sm text-slate-600">Pour un adhérent, le plus simple reste d&apos;ouvrir son accès depuis sa fiche : le compte est alors relié à ses adhésions. Ici, pour un bénévole ou une personne sans fiche.</p>
        <ActionForm action={createAccount} submit="Créer et inviter" reset className="mt-3 grid items-end gap-2 sm:grid-cols-3">
          <label><span className="label">Prénom et nom</span><input name="name" className="input" /></label>
          <label><span className="label">E-mail</span><input name="email" type="email" className="input" /></label>
          <label><span className="label">Accès</span><select name="role" defaultValue="ADHERENT" className="input">{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        </ActionForm>
      </details>
      <p className="text-xs text-slate-500">Personne, pas même le bureau, ne peut voir un mot de passe : il est chiffré. Le lien envoyé permet à la personne d&apos;en choisir un nouveau elle-même ; son ancien mot de passe reste valable jusque-là.</p>
    </div>
  );
}
