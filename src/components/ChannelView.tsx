import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { longDate, time } from "@/lib/format";
import { nextSession } from "@/lib/sessions";
import { Chat } from "./Chat";
import { RsvpButtons } from "./RsvpButtons";
import { deleteMessage, markRead, postMessage, togglePin, toggleMute } from "@/app/gestion/messages/actions";

/** Fil de discussion d'un canal (commun au back-office et à l'espace adhérent). */
export async function ChannelView({ id, user }: { id: string; user: { id: string; role: string; memberId: string | null } }) {
  const ch = await db.channel.findUnique({ where: { id }, include: { group: true, members: { include: { user: { select: { id: true, name: true, role: true } } } }, messages: { orderBy: { createdAt: "asc" }, take: 300, include: { user: { select: { name: true, role: true } } } } } });
  if (!ch) notFound();
  const me = ch.members.find((m) => m.userId === user.id);
  if (!me && user.role !== "ADMIN") notFound();
  const staff = user.role !== "ADHERENT";
  // prochaine séance du cours : réponse oui / non directement dans le fil
  const next = ch.groupId ? await nextSession(ch.groupId) : null;
  const rsvps = next ? await db.rsvp.findMany({ where: { sessionId: next.id }, include: { member: { select: { firstName: true, lastName: true } } } }) : [];
  const mine = next && user.memberId ? rsvps.find((r) => r.memberId === user.memberId)?.answer ?? null : null;
  const enrolled = next && user.memberId ? await db.enrollment.findFirst({ where: { groupId: ch.groupId!, memberId: user.memberId, status: { in: ["ACTIF", "ESSAI"] } } }) : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{ch.kind === "ANNONCES" ? "" : ch.kind === "GROUP" ? "" : ""} {ch.name}</h1>
        <span className="text-sm text-slate-500">{ch.members.length} membre(s)</span>
        {me && <form action={toggleMute.bind(null, ch.id)} className="ml-auto"><button className="text-xs text-slate-500 hover:underline">{me.muted ? "notifications coupées" : "notifications actives"}</button></form>}
      </div>
      {ch.description && <p className="text-sm text-slate-500">{ch.description}</p>}
      {next && (
        <div className="card flex flex-wrap items-center gap-3 p-3">
          <div className="min-w-0 flex-1 text-sm"><div className="font-medium first-letter:uppercase">Prochain cours : {longDate(next.start)} à {time(next.start)}</div>
            <div className="text-xs text-slate-500">{rsvps.filter((r) => r.answer === "OUI").length} viennent · {rsvps.filter((r) => r.answer === "NON").length} absents{staff && rsvps.length > 0 && ` — ${rsvps.filter((r) => r.answer === "NON").map((r) => r.member.firstName).join(", ") || "personne d'absent"}`}</div></div>
          {enrolled && <RsvpButtons sessionId={next.id} answer={mine} />}
        </div>
      )}
      <div className="card p-4">
        <Chat
          messages={ch.messages.map((m) => ({ id: m.id, body: m.body, at: m.createdAt.toISOString(), author: m.user.name, mine: m.userId === user.id, pinned: m.pinned, staff: m.user.role !== "ADHERENT" }))}
          post={postMessage.bind(null, ch.id)} canPost={!ch.adminsOnly || staff} staff={staff} admin={user.role === "ADMIN"}
          onRead={markRead.bind(null, ch.id)} onPin={togglePin} onDelete={deleteMessage}
        />
      </div>
    </div>
  );
}
