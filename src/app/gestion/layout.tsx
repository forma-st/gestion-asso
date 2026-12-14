import { requireStaff } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { db } from "@/lib/db";
import { Nav, type NavGroup } from "@/components/Nav";
import { Toaster } from "@/components/Toaster";
import { FormGuard } from "@/components/FormGuard";

export default async function GestionLayout({ children }: { children: React.ReactNode }) {
  const u = await requireStaff();
  const a = await getAsso();
  const admin = u.role === "ADMIN";
  const [pending, unread, giftReq, dueSoon] = await Promise.all([
    admin ? db.membership.count({ where: { status: { in: ["PREINSCRIPTION", "EN_ATTENTE"] } } }) : 0,
    db.channelMember.findMany({ where: { userId: u.id }, select: { channelId: true, lastReadAt: true } }).then((m) => m.length ? db.message.count({ where: { OR: m.map((x) => ({ channelId: x.channelId, createdAt: { gt: x.lastReadAt } })), NOT: { userId: u.id } } }) : 0),
    db.giftBooking.count({ where: { status: "DEMANDE" } }),
    admin ? db.deadline.count({ where: { doneAt: null, dueDate: { lte: new Date(Date.now() + 7 * 864e5) } } }) : 0,
  ]);
  const groups: NavGroup[] = [
    { label: "Au quotidien", items: [
      { href: "/gestion", label: "Tableau de bord", icon: "home" },
      ...(admin && u.teaches ? [{ href: "/gestion/groupes?mine=1", label: "Mes cours", icon: "lotus" }] : []),
      { href: "/gestion/planning", label: "Séances", icon: "calendar" },
      { href: "/gestion/fiches", label: "Fiches de séance", icon: "layers" },
      { href: "/pointage", label: "Pointage", icon: "check" },
      { href: "/gestion/messages", label: "Messages", icon: "chat", badge: unread },
    ] },
    // remonté : les documents officiels et l'échéancier ne doivent pas être cachés en bas du menu
    { label: "Administratif", items: [
      ...(admin ? [{ href: "/gestion/secretariat", label: "Secrétariat", icon: "clipboard", badge: dueSoon }] : []),
      { href: "/gestion/documents", label: "Documents", icon: "folder" },
      { href: "/gestion/materiel", label: admin ? "Matériel" : "Mon matériel", icon: "box" },
    ] },
    { label: "Les membres", items: [
      { href: "/gestion/adherents", label: "Adhérents", icon: "users" },
      ...(admin ? [{ href: "/gestion/adhesions", label: "Adhésions", icon: "form", badge: pending }] : []),
      { href: "/gestion/groupes", label: "Cours et groupes", icon: "lotus" },
      { href: "/gestion/intervenants", label: admin ? "Intervenants" : "Mes diplômes", icon: "user" },
      { href: "/gestion/evenements", label: "Événements", icon: "star" },
      { href: "/gestion/bons-cadeaux", label: "Bons cadeaux", icon: "gift", badge: giftReq },
      ...(admin ? [{ href: "/gestion/benevolat", label: "Bénévolat", icon: "hand" }] : []),
    ] },
    // rubrique à part : dossiers et pointage relèvent de la base santé, accès accordé encadrant par encadrant
    ...(admin || u.santeAccess ? [{ label: "Sport santé", items: [
      { href: "/gestion/sport-sante", label: "Dossiers", icon: "hand" },
      { href: "/gestion/sport-sante/creneaux", label: "Créneaux et pointage", icon: "calendar" },
      { href: "/gestion/sport-sante/suivi", label: "Suivi des séances", icon: "chart" },
      { href: "/gestion/sport-sante/questionnaires", label: "Questionnaires", icon: "form" },
    ] }] : []),
    ...(admin ? [{ label: "L'argent", items: [
      { href: "/gestion/paiements", label: "Paiements", icon: "euro" },
      { href: "/gestion/banque", label: "Banque", icon: "bank" },
      { href: "/gestion/factures", label: "Devis et factures", icon: "receipt" },
      { href: "/gestion/facturation", label: "Facturation mensuelle", icon: "repeat" },
      { href: "/gestion/clients", label: "Clients", icon: "building" },
      { href: "/gestion/compta", label: "Comptabilité", icon: "book" },
      { href: "/gestion/dons", label: "Reçus de dons", icon: "gift" },
    ] }] : []),
    { label: "L'association", items: [
      { href: "/gestion/installations", label: "Salles", icon: "pin" },
      ...(admin ? [
        { href: "/gestion/statistiques", label: "Statistiques", icon: "pie" },
        { href: "/gestion/site", label: "Site internet", icon: "globe" },
        { href: "/gestion/reglages", label: "Réglages", icon: "settings" },
      ] : []),
    ] },
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav groups={groups} user={{ name: u.name, role: u.role }} assoName={a.shortName || a.name} />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-9 print:p-0">{children}</main>
      <Toaster />
      <FormGuard />
    </div>
  );
}
