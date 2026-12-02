import Link from "next/link";
import { Icon } from "@/components/Icon";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { dateTime } from "@/lib/format";

export const metadata = { title: "Messages" };

export default async function MyChannels() {
  const u = await requireMember();
  const cms = await db.channelMember.findMany({ where: { userId: u.id }, include: { channel: { include: { group: { select: { color: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } } } } } });
  const rows = await Promise.all(cms.map(async (c) => ({ c, n: await db.message.count({ where: { channelId: c.channelId, createdAt: { gt: c.lastReadAt }, NOT: { userId: u.id } } }) })));
  rows.sort((a, b) => +(b.c.channel.messages[0]?.createdAt ?? 0) - +(a.c.channel.messages[0]?.createdAt ?? 0));
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">Messages</h1>
      <ul className="card divide-y divide-slate-100">
        {rows.map(({ c, n }) => <li key={c.channelId}><Link href={`/espace/messages/${c.channelId}`} className="flex items-center gap-3 px-4 py-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600" style={{ background: c.channel.group ? `${c.channel.group.color}22` : undefined }}><Icon name={c.channel.kind === "ANNONCES" ? "bell" : c.channel.kind === "GROUP" ? "lotus" : "chat"} className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><b className="block truncate">{c.channel.name}</b><span className="block truncate text-sm text-slate-500">{c.channel.messages[0] ? `${c.channel.messages[0].user.name.split(" ")[0]} : ${c.channel.messages[0].body}` : "Aucun message"}</span></div>
          <div className="text-right text-xs text-slate-500">{c.channel.messages[0] && dateTime(c.channel.messages[0].createdAt)}{n > 0 && <div className="ml-auto mt-1 w-fit rounded-full bg-rose-600 px-2 text-[#fff]">{n}</div>}</div>
        </Link></li>)}
        {!rows.length && <li className="p-6 text-center text-sm text-slate-500">Vous rejoindrez automatiquement la discussion de vos cours.</li>}
      </ul>
    </div>
  );
}
