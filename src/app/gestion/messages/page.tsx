import Link from "next/link";
import { Icon } from "@/components/Icon";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { saveChannel } from "./actions";

export const metadata = { title: "Messages" };

export default async function Messages() {
  const me = await requireStaff();
  const admin = isAdmin(me);
  const channels = await db.channel.findMany({
    where: admin ? {} : { members: { some: { userId: me.id } } },
    include: { group: { select: { color: true, active: true } }, members: { where: { userId: me.id } }, _count: { select: { members: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } } },
  });
  const unread = await Promise.all(channels.map((c) => c.members[0] ? db.message.count({ where: { channelId: c.id, createdAt: { gt: c.members[0].lastReadAt }, NOT: { userId: me.id } } }) : 0));
  const rows = channels.map((c, i) => ({ c, n: unread[i] })).sort((a, b) => (+(b.c.messages[0]?.createdAt ?? b.c.createdAt)) - (+(a.c.messages[0]?.createdAt ?? a.c.createdAt)));
  const groups = admin ? await db.group.findMany({ where: { active: true, season: { current: true } }, select: { id: true, name: true } }) : [];
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Messages" subtitle="Un fil par cours (créé automatiquement), des groupes sur mesure et un fil d'annonces." />
      <ul className="card divide-y divide-slate-100">
        {rows.map(({ c, n }) => (
          <li key={c.id}><Link href={`/gestion/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600" style={{ background: c.group ? `${c.group.color}22` : undefined }}><Icon name={c.kind === "ANNONCES" ? "bell" : c.kind === "GROUP" ? "lotus" : "chat"} className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><b className="truncate">{c.name}</b><span className="text-xs text-slate-400">{c._count.members} membres</span></div>
              <div className="truncate text-sm text-slate-500">{c.messages[0] ? `${c.messages[0].user.name.split(" ")[0]} : ${c.messages[0].body}` : "Aucun message"}</div></div>
            <div className="text-right text-xs text-slate-500">{c.messages[0] && dateTime(c.messages[0].createdAt)}{n > 0 && <div className="ml-auto mt-1 w-fit rounded-full bg-rose-600 px-2 text-[#fff]">{n}</div>}</div>
          </Link></li>
        ))}
        {!rows.length && <li className="p-6 text-center text-sm text-slate-500">Aucun fil. Les fils de cours apparaissent quand des adhérents ont un compte.</li>}
      </ul>
      {admin && (
        <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau groupe de discussion</summary>
          <div className="border-t border-slate-100 p-5">
            <ActionForm action={saveChannel.bind(null, null)} submit="Créer">
              <div className="grid gap-3 sm:grid-cols-2"><label><span className="label">Nom</span><input name="name" placeholder="Bénévoles Téléthon" className="input" /></label><label><span className="label">Description</span><input name="description" className="input" /></label></div>
              <div><span className="label">Ajouter les inscrits des cours</span><div className="flex flex-wrap gap-3">{groups.map((g) => <label key={g.id} className="flex items-center gap-1 text-sm"><input type="checkbox" name="groupId" value={g.id} /> {g.name}</label>)}</div></div>
              <div><span className="label">Ajouter par rôle</span><div className="flex flex-wrap gap-3 text-sm"><label className="flex items-center gap-1"><input type="checkbox" name="role" value="INTERVENANT" /> intervenants</label><label className="flex items-center gap-1"><input type="checkbox" name="role" value="ADHERENT" /> tous les adhérents</label></div></div>
              <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-1"><input type="checkbox" name="adminsOnly" /> seuls le bureau et les intervenants écrivent</label><label className="flex items-center gap-1"><input type="checkbox" name="announce" /> fil d&apos;annonces officiel</label></div>
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}
