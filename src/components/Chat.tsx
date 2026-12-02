"use client";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

type Msg = { id: string; body: string; at: string; author: string; mine: boolean; pinned: boolean; staff: boolean };
type Res = { ok?: string; error?: string } | null;

/** Fil de discussion : rafraîchi toutes les 15 s, envoi avec Entrée (Maj+Entrée = retour à la ligne). */
export function Chat({ messages, post, canPost, staff, onRead, onPin, onDelete, admin }: {
  messages: Msg[]; post: (s: Res, f: FormData) => Promise<Res>; canPost: boolean; staff: boolean; admin: boolean;
  onRead: () => Promise<void>; onPin: (id: string) => Promise<void>; onDelete: (id: string) => Promise<void>;
}) {
  const router = useRouter();
  const [state, run, pending] = useActionState(post, null);
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); onRead(); }, [messages.length, onRead]);
  useEffect(() => { if (state?.ok !== undefined) form.current?.reset(); }, [state]);
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 15000); return () => clearInterval(t); }, [router]);
  const fmt = (d: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(d));
  const pinned = messages.filter((m) => m.pinned);
  return (
    <div className="flex flex-col">
      {pinned.length > 0 && <div className="mb-3 space-y-1">{pinned.map((m) => <div key={m.id} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"><span className="whitespace-pre-line">{m.body}</span></div>)}</div>}
      <div role="log" aria-live="polite" aria-label="Messages" className="max-h-[60vh] min-h-[200px] space-y-2 overflow-y-auto pr-1">
        {messages.map((m) => (
          <div key={m.id} className={`group flex ${m.mine ? "justify-end" : ""}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-brand-600 text-[#fff]" : "bg-slate-100"}`}>
              {!m.mine && <div className={`mb-0.5 text-xs font-semibold ${m.staff ? "text-emerald-700" : "text-slate-600"}`}>{m.author}{m.staff ? " · équipe" : ""}</div>}
              <div className="whitespace-pre-line break-words">{m.body}</div>
              <div className={`mt-1 flex gap-2 text-xs ${m.mine ? "text-[rgba(255,255,255,.8)]" : "text-slate-500"}`}>{fmt(m.at)}
                {staff && <button type="button" onClick={() => onPin(m.id)} className="rounded px-1 text-slate-500 hover:text-slate-900">{m.pinned ? "désépingler" : "épingler"}</button>}
                {(m.mine || admin) && <button type="button" onClick={() => { if (window.confirm("Supprimer ce message ?")) onDelete(m.id); }} className="rounded px-1 text-slate-500 hover:text-rose-700">supprimer</button>}</div>
            </div>
          </div>
        ))}
        {!messages.length && <p className="py-8 text-center text-sm text-slate-400">Pas encore de message. Lancez la conversation !</p>}
        <div ref={end} />
      </div>
      {canPost ? (
        <form ref={form} action={run} className="mt-3 space-y-2">
          <div className="flex gap-2">
            <textarea name="body" rows={2} required placeholder="Votre message…" aria-label="Votre message" className="input flex-1" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !window.matchMedia("(pointer: coarse)").matches) { e.preventDefault(); form.current?.requestSubmit(); } }} />
            <button className="btn-primary self-end" disabled={pending}>{pending ? "…" : "Envoyer"}</button>
          </div>
          {staff && <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" name="email" /> envoyer aussi par e-mail (annonce importante)</label>}
          {state?.error && <p className="text-sm text-rose-700">{state.error}</p>}
        </form>
      ) : <p className="mt-3 text-center text-xs text-slate-500">Fil d&apos;annonces : seuls le bureau et les intervenants publient.</p>}
    </div>
  );
}
