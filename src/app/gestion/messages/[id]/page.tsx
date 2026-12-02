import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { Back } from "@/components/ui";
import { ChannelView } from "@/components/ChannelView";
import { ActionForm } from "@/components/ActionForm";
import { deleteChannel, removeFromChannel, saveChannel } from "../actions";

export const metadata = { title: "Discussion" };

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const ch = me.role === "ADMIN" ? await db.channel.findUnique({ where: { id }, include: { members: { include: { user: { select: { id: true, name: true, role: true } } } } } }) : null;
  const users = ch ? await db.user.findMany({ where: { active: true, NOT: { channelMembers: { some: { channelId: id } } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  return (
    <div className="max-w-3xl space-y-4">
      <Back href="/gestion/messages">Messages</Back>
      <ChannelView id={id} user={me} />
      {ch && (
        <details className="card"><summary className="cursor-pointer px-5 py-3 text-sm font-semibold">Membres ({ch.members.length}) et réglages</summary>
          <div className="space-y-3 border-t border-slate-100 p-5">
            <ul className="flex flex-wrap gap-1.5 text-xs">{ch.members.map((m) => <li key={m.userId} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5">{m.user.name}{ch.kind !== "GROUP" && <form action={removeFromChannel.bind(null, id, m.userId)}><button className="text-slate-400 hover:text-rose-600">✕</button></form>}</li>)}</ul>
            {ch.kind === "GROUP" ? <p className="text-xs text-slate-500">Fil de cours : les membres suivent automatiquement les inscriptions.</p> : (
              <ActionForm action={saveChannel.bind(null, id)} submit="Enregistrer" small>
                <input type="hidden" name="name" value={ch.name} />
                <select name="userId" multiple size={6} className="input">{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="adminsOnly" defaultChecked={ch.adminsOnly} /> seuls le bureau et les intervenants écrivent</label>
                <input type="hidden" name="announce" value={ch.kind === "ANNONCES" ? "on" : ""} />
              </ActionForm>
            )}
            {ch.kind !== "GROUP" && <form action={deleteChannel.bind(null, id)}><button data-confirm="Supprimer ce fil et tous ses messages ?" className="text-xs text-rose-600 hover:underline">Supprimer ce fil</button></form>}
          </div>
        </details>
      )}
    </div>
  );
}
