import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { fromParis, longDate, parisParts, time } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { addSession, cancelSession, restoreSession, setReplacement } from "../groupes/actions";
import { getAsso } from "@/lib/association";
import { calendarTokenFor } from "@/lib/agenda";
import { baseUrl } from "@/lib/urls";
import { AgendaShare } from "@/components/AgendaShare";
import { CopyLink } from "@/components/CopyLink";
import { renewCalendarLink } from "@/app/espace/actions";

export const metadata = { title: "Séances" };

export default async function Planning({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const me = await requireStaff();
  const a = await getAsso();
  const w = Number((await searchParams).w ?? 0) || 0;
  const today = parisParts(new Date());
  const d0 = new Date(Date.UTC(today.y, today.m - 1, today.d));
  const dow = d0.getUTCDay() || 7;
  d0.setUTCDate(d0.getUTCDate() - dow + 1 + w * 7);
  const k0 = d0.toISOString().slice(0, 10);
  const d7 = new Date(d0); d7.setUTCDate(d7.getUTCDate() + 7);
  const from = fromParis(k0), to = fromParis(d7.toISOString().slice(0, 10));
  const mine = me.role === "INTERVENANT" ? { OR: [{ group: { intervenantId: me.id } }, { groupId: null }] } : {};
  const [sessions, groups, events] = await Promise.all([
    db.session.findMany({ where: { start: { gte: from, lt: to }, ...mine }, orderBy: { start: "asc" }, include: { group: { include: { intervenant: true, facility: true, _count: { select: { enrollments: { where: { status: { in: ["ACTIF", "ESSAI"] } } } } } } }, event: true, rsvps: { select: { answer: true } }, _count: { select: { attendances: { where: { present: true } } } } } }),
    db.group.findMany({ where: { active: true, season: { current: true } }, select: { id: true, name: true } }),
    db.event.findMany({ where: { start: { gte: from, lt: to } }, orderBy: { start: "asc" } }),
  ]);
  const byDay = new Map<string, typeof sessions>();
  for (const s of sessions) { const k = parisParts(s.start).key; byDay.set(k, [...(byDay.get(k) ?? []), s]); }
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(d0); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title="Séances" subtitle={`Semaine du ${longDate(from)}`} actions={<><Link href={`?w=${w - 1}`} className="btn-secondary" aria-label="Semaine précédente">←</Link><Link href="?w=0" className="btn-secondary">Cette semaine</Link><Link href={`?w=${w + 1}`} className="btn-secondary" aria-label="Semaine suivante">→</Link></>} />
      {days.map((k) => {
        const list = byDay.get(k) ?? []; const ev = events.filter((e) => parisParts(e.start).key === k);
        if (!list.length && !ev.length) return null;
        return (
          <section key={k}>
            <h2 className="mb-2 text-sm font-semibold first-letter:uppercase text-slate-500">{longDate(fromParis(k, "12:00"))}</h2>
            <div className="space-y-2">
              {ev.map((e) => <Link key={e.id} href={`/gestion/evenements/${e.id}`} className="card flex items-center gap-3 border-l-4 border-amber-500 p-3 text-sm"><b>{e.title}</b><span className="text-slate-500">{time(e.start)}, {e.location}</span></Link>)}
              {list.map((s) => {
                const cancelled = s.status === "ANNULEE"; const past = s.end < new Date();
                return (
                  <div key={s.id} className={`card border-l-4 p-3 ${cancelled ? "opacity-60" : ""}`} style={{ borderLeftColor: s.group?.color ?? "#94a3b8" }}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="tabular-nums font-semibold">{time(s.start)}–{time(s.end)}</span>
                      <b className={cancelled ? "line-through" : ""}>{s.group?.name ?? s.event?.title ?? s.note ?? "Séance"}</b>
                      <span className="text-slate-500">{s.group?.facility?.name}{s.replacement ? `, remplacé(e) par ${s.replacement}` : s.group?.intervenant ? `, ${s.group.intervenant.name}` : ""}</span>
                      {cancelled && <Badge className="bg-rose-100 text-rose-700">annulée{s.note && s.note !== "Annulée" ? ` : ${s.note}` : ""}</Badge>}
                      <span className="ml-auto text-xs text-slate-500">{past ? `${s._count.attendances} présent(s)` : `${s.rsvps.filter((r) => r.answer === "OUI").length} oui, ${s.rsvps.filter((r) => r.answer === "NON").length} non / ${s.group?._count.enrollments ?? 0}`}</span>
                      {!cancelled && <Link href={`/pointage?s=${s.id}`} className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100">Pointer</Link>}
                    </div>
                    {!past && (
                      <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-link-600">Annuler, remplacement…</summary>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          {cancelled ? <form action={restoreSession.bind(null, s.id)}><button className="btn-secondary">Rétablir la séance</button></form> : (
                            <ActionForm action={cancelSession.bind(null, s.id)} submit="Annuler la séance" small><input name="reason" placeholder="Motif (salle indisponible, intervenante malade…)" className="input" /><label className="flex items-center gap-2 text-xs"><input type="checkbox" name="mail" defaultChecked /> prévenir aussi par e-mail</label></ActionForm>
                          )}
                          <ActionForm action={setReplacement.bind(null, s.id)} submit="Enregistrer" small><input name="replacement" defaultValue={s.replacement ?? ""} placeholder="Intervenant(e) remplaçant(e)" className="input" /><input name="note" defaultValue={cancelled ? "" : s.note ?? ""} placeholder="Note (thème, salle changée…)" className="input" /></ActionForm>
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {!sessions.length && !events.length && <p className="text-sm text-slate-500">Aucune séance cette semaine.</p>}
      <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">Partager l&apos;agenda</summary>
        <div className="space-y-4 border-t border-slate-100 p-5 text-sm">
          <div><h3 className="mb-1 font-semibold">Mon agenda ({isAdmin(me) ? "tous les cours et événements" : "mes cours"})</h3><AgendaShare token={await calendarTokenFor(me.id)} renew={renewCalendarLink} /></div>
          <div><h3 className="mb-1 font-semibold">Adhérents</h3><p className="text-slate-600">Chaque adhérent retrouve l&apos;onglet <b>Agenda</b> dans son espace, avec son propre lien d&apos;abonnement : {a.agendaMembersAll ? "tous les cours publics de l'association" : "ses cours"} et les événements (sauf réunions internes).</p></div>
          {a.agendaPublic ? <div><h3 className="mb-1 font-semibold">Agenda public</h3><p className="text-slate-600">Cours publics et événements publics, à mettre sur le site de la mairie ou les réseaux : <code className="text-xs">{baseUrl()}/api/agenda/public.ics</code> <CopyLink url={`${baseUrl()}/api/agenda/public.ics`} /></p></div> : <p className="text-xs text-slate-500">Agenda public désactivé (Réglages).</p>}
        </div>
      </details>
      {isAdmin(me) && (
        <details className="card"><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Séance ponctuelle (stage, atelier, rattrapage)</summary>
          <div className="border-t border-slate-100 p-5"><ActionForm action={addSession} submit="Ajouter" reset className="grid items-end gap-2 sm:grid-cols-5"><label><span className="label">Cours</span><select name="groupId" className="input"><option value="">Hors cours</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label><span className="label">Date</span><input name="day" type="date" className="input" /></label><label><span className="label">Début</span><input name="start" type="time" className="input" /></label><label><span className="label">Fin</span><input name="end" type="time" className="input" /></label><label><span className="label">Intitulé</span><input name="note" placeholder="Stage yoga nidra…" className="input" /></label></ActionForm></div>
        </details>
      )}
    </div>
  );
}
