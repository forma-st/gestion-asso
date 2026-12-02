"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ToastTone } from "@/lib/toast";

type T = { key: string; title: string; body?: string | null; link?: string | null; tone: ToastTone; icon: string };

/** Icône et ton d'après le texte de la notification (paiement reçu, relance, message…). */
function look(title: string, type?: string): { icon: string; tone: ToastTone } {
  const t = title.toLowerCase();
  if (/accept|sign|payé|paiement reçu|réglé|confirm|enregistr|envoyé/.test(t)) return { icon: "ok", tone: "success" };
  if (/refus|échec|retard|erreur|annul|rejet/.test(t)) return { icon: "alert", tone: "error" };
  if (/relance|e-mail/.test(t)) return { icon: "mail", tone: "info" };
  if (type === "MESSAGE" || type === "MENTION") return { icon: "chat", tone: "info" };
  return { icon: "bell", tone: "info" };
}
const TONE: Record<ToastTone, string> = { success: "bg-emerald-100 text-emerald-800", info: "bg-brand-50 text-brand-700", error: "bg-rose-100 text-rose-800" };
const SVG: Record<string, React.ReactNode> = {
  ok: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  alert: <><path d="M12 8v5M12 16.5h.01" /><circle cx="12" cy="12" r="9" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  bell: <><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
};

/** Notifications flottantes en bas à droite : nouvelles notifications (interrogées toutes les 25 s) et confirmations locales. */
export function Toaster() {
  const [list, setList] = useState<T[]>([]);
  const since = useRef<string | null>(null);
  const hover = useRef(false);
  const router = useRouter();

  const push = (t: T) => {
    setList((l) => [...l.filter((x) => x.key !== t.key), t].slice(-4));
    const close = () => { if (hover.current) { setTimeout(close, 2000); return; } setList((l) => l.filter((x) => x.key !== t.key)); };
    setTimeout(close, 12000);
  };

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/notifications/flux${since.current ? `?since=${encodeURIComponent(since.current)}` : ""}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { now: string; items: { id: string; type: string; title: string; body: string | null; link: string | null }[] };
        if (stop) return;
        since.current = j.now;
        for (const n of j.items) push({ key: n.id, title: n.title, body: n.body, link: n.link, ...look(n.title, n.type) });
        if (j.items.length) router.refresh();
      } catch { /* hors ligne : on réessaiera */ }
    };
    poll();
    const id = setInterval(poll, 25_000);
    const onVis = () => document.visibilityState === "visible" && poll();
    const onLocal = (e: Event) => {
      const d = (e as CustomEvent).detail as { title: string; body?: string; tone?: ToastTone; link?: string };
      const l = look(d.title);
      push({ key: `l${Date.now()}${Math.random()}`, title: d.title, body: d.body, link: d.link, tone: d.tone ?? l.tone, icon: d.tone === "error" ? "alert" : d.tone === "success" ? "ok" : l.icon });
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("app:toast", onLocal);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("app:toast", onLocal); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-live="polite" onMouseEnter={() => (hover.current = true)} onMouseLeave={() => (hover.current = false)} onFocus={() => (hover.current = true)} onBlur={() => (hover.current = false)} className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 print:hidden">
      {list.map((t) => (
        <div key={t.key} role="status" className="toast-in pointer-events-auto flex items-center gap-3 rounded-xl bg-white p-3 pr-1 shadow-[0_12px_30px_-18px_rgba(28,42,36,.45)] ring-1 ring-slate-300">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${TONE[t.tone]}`} aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">{SVG[t.icon] ?? SVG.bell}</svg>
          </span>
          <button type="button" onClick={() => { if (t.link) router.push(t.link); setList((l) => l.filter((x) => x.key !== t.key)); }} className="min-w-0 flex-1 text-left">
            <span className="block font-semibold leading-snug">{t.title}</span>
            {t.body && <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{t.body}</span>}
          </button>
          <button type="button" onClick={() => setList((l) => l.filter((x) => x.key !== t.key))} aria-label="Fermer la notification" className="flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-lg text-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">×</button>
        </div>
      ))}
    </div>
  );
}
