"use client";
import { useOptimistic, useTransition } from "react";
import { answerRsvp } from "@/app/espace/actions";

/** « Je viens » / « Je ne viens pas » au prochain cours, en un geste. */
export function RsvpButtons({ sessionId, answer, compact = false }: { sessionId: string; answer: string | null; compact?: boolean }) {
  const [opt, setOpt] = useOptimistic(answer);
  const [, start] = useTransition();
  const go = (a: "OUI" | "NON") => start(async () => { setOpt(a); await answerRsvp(sessionId, a); });
  const base = `whitespace-nowrap ${compact ? "min-h-11 px-3 py-2 text-[15px]" : "min-h-12 px-3 py-2.5 text-base"}`;
  return (
    <div className="flex gap-2" role="group" aria-label="Ma réponse">
      <button type="button" onClick={() => go("OUI")} aria-pressed={opt === "OUI"} className={`flex-1 rounded-xl border font-semibold transition-colors sm:flex-none ${base} ${opt === "OUI" ? "border-brand-600 bg-brand-600 text-[#fff]" : !opt ? "border-brand-600 bg-white text-brand-700 ring-1 ring-brand-600" : "border-slate-300 bg-white text-slate-800 hover:border-brand-600"}`}>{opt === "OUI" ? "✓ Je viens" : "Je viens"}</button>
      <button type="button" onClick={() => go("NON")} aria-pressed={opt === "NON"} className={`flex-1 rounded-xl border font-semibold transition-colors sm:flex-none ${base} ${opt === "NON" ? "border-slate-700 bg-slate-700 text-[#fff]" : "border-slate-300 bg-white text-slate-800 hover:border-slate-500"}`}>{opt === "NON" ? "✓ Je ne viens pas" : "Je ne viens pas"}</button>
    </div>
  );
}
