import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { TwoFactorSetup } from "@/components/TwoFactorSetup";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { changePassword } from "@/app/compte/actions";
import { requestErasure, updateMyProfile } from "../actions";
import { LogoutForm } from "@/components/LogoutForm";

export const metadata = { title: "Mon profil" };

export default async function Profile() {
  const u = await requireMember();
  const [m, a] = await Promise.all([u.memberId ? db.member.findUnique({ where: { id: u.memberId } }) : null, getAsso()]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">{u.name}</h1>
      {m && (
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Mes coordonnées</h2>
          <ActionForm action={updateMyProfile} submit="Enregistrer">
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Téléphone</span><input name="phone" type="tel" defaultValue={m.phone ?? ""} className="input" /></label>
              <span className="hidden sm:block" />
              <label className="sm:col-span-2"><span className="label">Adresse</span><input name="address" autoComplete="street-address" defaultValue={m.address ?? ""} className="input" /></label>
              <label><span className="label">Code postal</span><input name="postalCode" autoComplete="postal-code" inputMode="numeric" defaultValue={m.postalCode ?? ""} className="input" /></label>
              <label><span className="label">Ville</span><input name="city" autoComplete="address-level2" defaultValue={m.city ?? ""} className="input" /></label>
              <label><span className="label">Personne à prévenir</span><input name="emergencyName" defaultValue={m.emergencyName ?? ""} className="input" /></label>
              <label><span className="label">Son téléphone</span><input name="emergencyPhone" type="tel" defaultValue={m.emergencyPhone ?? ""} className="input" /></label>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <div className="font-medium">Santé : {m.healthDocAt ? `document du ${date(m.healthDocAt)}` : "aucun document"}</div>
              {a.healthRule !== "AUCUN" && <label className="mt-2 flex items-start gap-2"><input type="checkbox" name="healthAttest" className="mt-1" /> J&apos;atteste avoir rempli le questionnaire de santé et répondu NON à toutes les questions.</label>}
              <label className="mt-2 block"><span className="label">ou envoyer mon certificat médical (photo ou PDF)</span><input name="healthFile" type="file" accept="image/*,application/pdf" className="input" /></label>
            </div>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="imageConsent" defaultChecked={m.imageConsent} className="mt-1" /> J&apos;autorise l&apos;utilisation de photos où j&apos;apparais.</label>
          </ActionForm>
        </section>
      )}
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Sécurité</h2>
        <ActionForm action={changePassword} submit="Changer le mot de passe" reset small className="grid gap-2 sm:grid-cols-3"><label><span className="label">Mot de passe actuel</span><input name="current" type="password" autoComplete="current-password" className="input" /></label><label><span className="label">Nouveau mot de passe</span><input name="next" type="password" autoComplete="new-password" className="input" /></label><label><span className="label">Confirmation</span><input name="confirm" type="password" autoComplete="new-password" className="input" /></label></ActionForm>
        {u.role !== "ADHERENT" && <div><h3 className="mb-2 text-sm font-medium">Vérification en deux étapes {u.totpEnabled ? "(activée)" : "(conseillée pour le bureau)"}</h3><TwoFactorSetup enabled={u.totpEnabled} /></div>}
        <div className="flex items-center gap-3 text-sm"><span>Thème</span><ThemeSwitch /></div>
      </section>
      <section className="card space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Mes données</h2>
        <p className="text-slate-500">Vos données servent uniquement à la vie de l&apos;association. Vous pouvez les télécharger ou demander leur effacement.</p>
        <div className="flex flex-wrap gap-3"><a href="/api/mes-donnees" className="btn-secondary">Télécharger mes données</a><form action={requestErasure}><button className="btn-secondary" data-confirm="Demander au bureau d'effacer vos données ? Votre compte et votre fiche seront supprimés après vérification.">Demander l&apos;effacement</button></form></div>
      </section>
      <LogoutForm><button className="btn-secondary w-full">Se déconnecter</button></LogoutForm>
    </div>
  );
}
