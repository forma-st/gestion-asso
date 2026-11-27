import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { ChannelView } from "@/components/ChannelView";

export default async function MyChannel({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireMember();
  const { id } = await params;
  return <div className="space-y-3"><Link href="/espace/messages" className="text-sm text-slate-500">← Messages</Link><ChannelView id={id} user={u} /></div>;
}
