"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type M = { id: string; name: string; trial?: boolean; noHealth?: boolean; phone?: string | null; gift?: boolean; card?: number | null };
type S = { id: string; start: string; end: string; group: string; color: string; note: string | null; members: M[]; marks: Record<string, boolean>; rsvp: Record<string, string> };
type Data = { at: string; user: string; sessions: S[]; others: M[] };
type Mark = { sessionId: string; memberId: string; present: boolean; at: string };

const DATA = "pointage:data", OUT = "pointage:outbox", EXTRA = "pointage:extra";
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...o, timeZone: "Europe/Paris" }).format(new Date(d));

/**
 * Pointage des présences utilisable sans réseau : la liste des inscrits est gardée sur le téléphone,
 * chaque pointage part dans une file d'attente locale envoyée dès que la connexion revient.
 */
export function Pointage({ initial }: { initial?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [outbox, setOutbox] = useState<Mark[]>([]);
  const [online, setOnline] = useState(true);
  const [sid, setSid] = useState<string | undefined>(initial);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [extra, setExtra] = useState<Record<string, M[]>>({});

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/pointage/data", { cache: "no-store" });
      if (r.status === 401) { location.href = "/connexion"; return; }
      if (!r.ok) throw new Error();
      const d = (await r.json()) as Data;
      setData(d); write(DATA, d);
    } catch { const c = read<Data | null>(DATA, null); if (c) setData(c); }
  }, []);

  const sync = useCallback(async () => {
    const box = read<Mark[]>(OUT, []);
    if (!box.length || !navigator.onLine) return;
    setSyncing(true);
    try {
      const r = await fetch("/api/pointage/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marks: box }) });
      if (!r.ok) throw new Error();
      // on ne retire que ce qui a été envoyé (d'autres pointages ont pu arriver entre-temps)
      const left = read<Mark[]>(OUT, []).filter((m) => !box.some((b) => b.sessionId === m.sessionId && b.memberId === m.memberId && b.at === m.at));
      write(OUT, left); setOutbox(left);
      setMsg(`✓ ${box.length} pointage(s) envoyé(s)`); setTimeout(() => setMsg(""), 3000);
    } catch { setMsg("Envoi impossible pour l'instant : réessai automatique."); }
    setSyncing(false);
  }, []);

  useEffect(() => {
    setOutbox(read(OUT, [])); setExtra(read(EXTRA, {}));
    // hors ligne, la page vient du cache : la séance demandée est relue dans l'adresse
    const fromUrl = new URLSearchParams(location.search).get("s"); if (fromUrl) setSid(fromUrl);
    const c = read<Data | null>(DATA, null); if (c) setData(c);
    setOnline(navigator.onLine);
    load().then(sync);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const on = () => { setOnline(true); sync().then(load); }, off = () => setOnline(false);
    const vis = () => { if (document.visibilityState === "visible") sync(); };
    window.addEventListener("online", on); window.addEventListener("offline", off); document.addEventListener("visibilitychange", vis);
    const t = setInterval(sync, 30000);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); document.removeEventListener("visibilitychange", vis); clearInterval(t); };
  }, [load, sync]);

  const sessions = data?.sessions ?? [];
  // séance par défaut : celle en cours ou la plus proche
  const current = useMemo(() => {
    if (sid) return sessions.find((s) => s.id === sid);
    const now = Date.now();
    return [...sessions].sort((a, b) => Math.abs(+new Date(a.start) - now) - Math.abs(+new Date(b.start) - now))[0];
  }, [sessions, sid]);

  const state = (s: S, mid: string): boolean | undefined => {
    const local = [...outbox].reverse().find((m) => m.sessionId === s.id && m.memberId === mid);
    return local ? local.present : s.marks[mid];
  };
  const mark = (s: S, mid: string, present: boolean) => {
    const m: Mark = { sessionId: s.id, memberId: mid, present, at: new Date().toISOString() };
    const box = [...read<Mark[]>(OUT, []).filter((x) => !(x.sessionId === s.id && x.memberId === mid)), m];
    write(OUT, box); setOutbox(box);
    if (navigator.onLine) sync();
  };
  const addExtra = (s: S, m: M) => { const n = { ...extra, [s.id]: [...(extra[s.id] ?? []), m] }; setExtra(n); write(EXTRA, n); mark(s, m.id, true); setQ(""); };

  if (!data) return <div className="p-6 text-center text-slate-500">{online ? "Chargement…" : "Hors ligne et aucune donnée enregistrée : ouvrez cette page une fois avec du réseau avant la séance."}</div>;
  const list = current ? [...current.members, ...(extra[current.id] ?? []).filter((x) => !current.members.some((m) => m.id === x.id))] : [];
  const presents = current ? list.filter((m) => state(current, m.id) === true).length : 0;
  const pending = outbox.length;
  return (
    <div className="mx-auto max-w-xl pb-24">
      <div className={`sticky top-0 z-10 flex items-center gap-2 px-4 py-2 text-sm ${online ? "bg-emerald-700" : "bg-amber-800"} text-[#fff]`}>
        <span>{online ? "En ligne" : "Hors ligne : les pointages sont gardés sur le téléphone"}</span>
        <span className="ml-auto">{pending ? `${pending} à envoyer` : "tout est envoyé"}</span>
        {pending > 0 && online && <button onClick={sync} disabled={syncing} className="rounded bg-[rgba(255,255,255,.25)] px-2 py-0.5">{syncing ? "…" : "Envoyer"}</button>}
      </div>
      {msg && <div className="bg-slate-800 px-4 py-1.5 text-center text-xs text-[#fff]">{msg}</div>}
      <div className="px-4 pt-4">
        <div className="flex items-center gap-2"><a href="/gestion" className="text-sm font-medium text-slate-600">‹ Gestion</a><h1 className="ml-auto text-lg font-semibold">Pointage</h1></div>
        <label htmlFor="seance" className="sr-only">Séance</label><select id="seance" value={current?.id ?? ""} onChange={(e) => { setSid(e.target.value); history.replaceState(null, "", `/pointage?s=${e.target.value}`); }} className="input mt-3 text-base">
          {sessions.map((s) => <option key={s.id} value={s.id}>{fmt(s.start, { weekday: "short", day: "numeric", month: "short" })} {fmt(s.start, { hour: "2-digit", minute: "2-digit" })}, {s.group}</option>)}
        </select>
        {!sessions.length && <p className="mt-6 text-center text-slate-500">Aucune séance cette semaine.</p>}
      </div>
      {current && (
        <>
          <div className="mt-3 flex items-center gap-3 px-4"><span className="h-3 w-3 rounded-full" style={{ background: current.color }} /><b>{current.group}</b><span className="ml-auto text-2xl font-semibold tabular-nums text-emerald-700">{presents}<span className="text-sm font-normal text-slate-500"> / {list.length}</span></span></div>
          <div className="mt-2 flex flex-wrap gap-2 px-4 text-sm">{(() => { const yes = list.filter((m) => state(current, m.id) === undefined && current.rsvp[m.id] === "OUI"); const rest = list.filter((m) => state(current, m.id) === undefined); return <>{yes.length > 0 && <button onClick={() => yes.forEach((m) => mark(current, m.id, true))} className="min-h-11 rounded-lg bg-emerald-50 px-3 font-semibold text-emerald-800 ring-1 ring-emerald-200">✓ Présents : les {yes.length} qui ont dit oui</button>}{rest.length > 0 && <button onClick={() => { if (window.confirm(`Marquer absentes les ${rest.length} personnes pas encore pointées ?`)) rest.forEach((m) => mark(current, m.id, false)); }} className="min-h-11 rounded-lg px-3 font-medium text-slate-600 ring-1 ring-slate-300">Absents : les {rest.length} non pointés</button>}</>; })()}</div>
          <ul className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
            {list.map((m) => { const st = state(current, m.id); const r = current.rsvp[m.id]; return (
              <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                <button onClick={() => mark(current, m.id, st !== true)} aria-label={`${m.name} : ${st === true ? "présent, toucher pour marquer absent" : "toucher pour marquer présent"}`} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-base font-medium">{m.name}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
                    <span className={r === "NON" ? "font-medium text-rose-700" : undefined}>{r === "OUI" ? "a dit oui" : r === "NON" ? "a prévenu de son absence" : "pas de réponse"}</span>
                    {m.trial && <span>, essai</span>}{m.gift && <span>, bon cadeau</span>}
                    {m.noHealth && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">certificat manquant</span>}
                    {m.card != null && (m.card > 0 ? <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800">carte : {m.card} séance{m.card > 1 ? "s" : ""}</span> : <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">carte terminée</span>)}
                  </div>
                </button>
                <button onClick={() => mark(current, m.id, false)} aria-label={`${m.name} : absent`} aria-pressed={st === false} className={`h-11 w-11 rounded-full text-lg ${st === false ? "bg-rose-600 text-[#fff]" : st === undefined && r === "NON" ? "bg-rose-50 text-rose-700 ring-2 ring-rose-300" : "text-slate-500 ring-1 ring-slate-300"}`}>✕</button>
                <button onClick={() => mark(current, m.id, true)} aria-label={`${m.name} : présent`} aria-pressed={st === true} className={`h-11 w-11 rounded-full text-lg ${st === true ? "bg-emerald-600 text-[#fff]" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"}`}>✓</button>
              </li>); })}
          </ul>
          <div className="px-4 pt-4">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de la personne" aria-label="Ajouter un participant (rattrapage, essai)" className="input" />
            {q.length > 1 && <ul className="mt-1 rounded-xl ring-1 ring-slate-200">{data.others.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()) && !list.some((l) => l.id === o.id)).slice(0, 6).map((o) => <li key={o.id}><button onClick={() => addExtra(current, o)} className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50">{o.name}</button></li>)}</ul>}
            <p className="mt-4 text-xs text-slate-500">Données du {fmt(data.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Astuce : ajoutez cette page à l&apos;écran d&apos;accueil pour l&apos;ouvrir même sans réseau.</p>
          </div>
        </>
      )}
    </div>
  );
}
