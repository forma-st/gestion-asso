import { requireStaff } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { db } from "@/lib/db";
import { Nav, type NavItem } from "@/components/Nav";
import { Toaster } from "@/components/Toaster";

export default async function GestionLayout({ children }: { children: React.ReactNode }) {
  const u = await requireStaff();
  const a = await getAsso();
  const admin = u.role === "ADMIN";
  const [pending, unread] = await Promise.all([
    admin ? db.membership.count({ where: { status: { in: ["PREINSCRIPTION", "EN_ATTENTE"] } } }) : 0,
    db.channelMember.findMany({ where: { userId: u.id }, select: { channelId: true, lastReadAt: true } }).then((m) => m.length ? db.message.count({ where: { OR: m.map((x) => ({ channelId: x.channelId, createdAt: { gt: x.lastReadAt } })), NOT: { userId: u.id } } }) : 0),
  ]);
  const items: NavItem[] = [
    { href: "/gestion", label: "Tableau de bord", emoji: "🏠" },
    { href: "/gestion/adherents", label: "Adhérents", emoji: "👥" },
    ...(admin ? [{ href: "/gestion/adhesions", label: "Adhésions", emoji: "📝", badge: pending }, { href: "/gestion/paiements", label: "Paiements", emoji: "💶" }] : []),
    { href: "/gestion/groupes", label: "Cours et groupes", emoji: "🧘" },
    { href: "/gestion/planning", label: "Séances", emoji: "📅" },
    { href: "/pointage", label: "Pointage", emoji: "✅" },
    { href: "/gestion/evenements", label: "Événements", emoji: "🎉" },
    { href: "/gestion/messages", label: "Messages", emoji: "💬", badge: unread },
    { href: "/gestion/installations", label: "Installations", emoji: "🏟️" },
    { href: "/gestion/documents", label: "Documents", emoji: "📁" },
    ...(admin ? [
      { href: "/gestion/compta", label: "Comptabilité", emoji: "📒" },
      { href: "/gestion/banque", label: "Banque", emoji: "🏦" },
      { href: "/gestion/factures", label: "Devis et factures", emoji: "🧾" },
      { href: "/gestion/facturation", label: "Facturation mensuelle", emoji: "🔁" },
      { href: "/gestion/clients", label: "Clients", emoji: "🏢" },
      { href: "/gestion/statistiques", label: "Statistiques", emoji: "📊" },
      { href: "/gestion/benevolat", label: "Bénévolat", emoji: "🤝" },
      { href: "/gestion/dons", label: "Reçus de dons", emoji: "🎁" },
      { href: "/gestion/site", label: "Site internet", emoji: "🌐" },
      { href: "/gestion/reglages", label: "Réglages", emoji: "⚙️" },
    ] : []),
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav items={items} user={{ name: u.name, role: u.role }} assoName={a.shortName || a.name} />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8 print:p-0">{children}</main>
      <Toaster />
    </div>
  );
}
