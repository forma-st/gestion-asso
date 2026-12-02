import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { db } from "@/lib/db";
import { EspaceTabs } from "./Tabs";
import { Toaster } from "@/components/Toaster";
import { FormGuard } from "@/components/FormGuard";

/** Espace adhérent : pensé pour le téléphone (onglets en bas d'écran, installable comme une appli). */
export default async function EspaceLayout({ children }: { children: React.ReactNode }) {
  const u = await requireMember();
  const a = await getAsso();
  const cms = await db.channelMember.findMany({ where: { userId: u.id }, select: { channelId: true, lastReadAt: true } });
  const unread = cms.length ? await db.message.count({ where: { OR: cms.map((x) => ({ channelId: x.channelId, createdAt: { gt: x.lastReadAt } })), NOT: { userId: u.id } } }) : 0;
  return (
    <div className="min-h-screen pb-24" style={{ ["--site" as string]: a.siteColor }}>
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-[color:var(--page-bg)]/90 px-4 py-3 backdrop-blur">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/api/logo?mark" alt="" className="h-8 w-8 rounded-lg" />
        <b className="truncate">{a.shortName || a.name}</b>
        {u.role !== "ADHERENT" && <Link href="/gestion" className="ml-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">Gestion</Link>}
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5">{children}</main>
      <EspaceTabs unread={unread} />
      <Toaster />
      <FormGuard />
    </div>
  );
}
