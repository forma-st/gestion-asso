import { subscribeLinks } from "@/lib/agenda";
import { CopyLink } from "./CopyLink";

/** Boutons d'abonnement à l'agenda (application Agenda du téléphone, Google, Outlook). */
export function AgendaShare({ token, renew }: { token: string; renew?: () => Promise<void> }) {
  const l = subscribeLinks(token);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <a href={l.webcal} className="btn-primary py-1.5">Ajouter à mon téléphone</a>
        <a href={l.google} target="_blank" className="btn-secondary py-1.5">Google Agenda</a>
        <a href={l.outlook} target="_blank" className="btn-secondary py-1.5">Outlook</a>
      </div>
      <div className="text-xs text-slate-500">L&apos;agenda se met à jour tout seul (cours annulés, remplacements, événements). Lien personnel : <CopyLink url={l.https} label="copier l'adresse" />{renew && <> · <form action={renew} className="inline"><button data-confirm="Changer votre lien d&apos;agenda ? Les abonnements existants (téléphone, Google…) ne se mettront plus à jour : il faudra se réabonner." className="text-xs text-slate-500 underline">changer le lien</button></form></>}</div>
    </div>
  );
}
