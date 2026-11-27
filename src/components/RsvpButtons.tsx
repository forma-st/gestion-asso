"use client";
import { useOptimistic, useTransition } from "react";
import { answerRsvp } from "@/app/espace/actions";

/** « Je viens » / « Je ne viens pas » au prochain cours, en un geste. */
export function RsvpButtons({ sessionId, answer, compact = false }: { sessionId: string; answer: string | null; compact?: boolean }) {
  const [opt, setOpt] = useOptimistic(answer);
  const [, start] = useTransition();
  const go = (a: "OUI" | "NON") => start(async () => { setOpt(a); await answerRsvp(sessionId, a); });
  const base = compact ? "px-3 py-1.5 text-sm" : "px-4 py-2.5 text-base";
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => go("OUI")} aria-pressed={opt === "OUI"} className={`rounded-xl font-semibold transition ${base} ${opt === "OUI" ? "bg-emerald-600 text-[#fff] shadow" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}>👍 Je viens</button>
      <button type="button" onClick={() => go("NON")} aria-pressed={opt === "NON"} className={`rounded-xl font-semibold transition ${base} ${opt === "NON" ? "bg-rose-600 text-[#fff] shadow" : "bg-rose-50 text-rose-700 hover:bg-rose-100"}`}>✋ Absent(e)</button>
    </div>
  );
}
