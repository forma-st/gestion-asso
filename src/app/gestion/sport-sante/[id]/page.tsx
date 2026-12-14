import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { WEEKDAYS, ageAt, date, parisParts } from "@/lib/format";
import { baseUrl } from "@/lib/urls";
import { type Assess, type Log, type Person, KINDS, LEVELS, LIMITS, ORIGINS, PATHOLOGIES, QAAP, STATUSES, STOP_SIGNS, SUPERVISION, TESTS, bmi, logAccess, requireSante, sdb, tm6Theory, unseal } from "@/lib/sante";
import { Back, Badge, Card } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { AssessmentFields, HdsNotice, PersonFields } from "../parts";
import { QUESTIONNAIRES, byCode } from "@/lib/questionnaires";
import { type Stored, deleteAnswer, sendLink } from "../questionnaires/actions";
import { addAssessment, addLog, deleteAssessment, deleteBeneficiary, deleteLog, newFormLink, updatePerson } from "../actions";

export const metadata = { title: "Dossier sport santé" };

export default async function Dossier({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireSante();
  const { id } = await params;
  const b = await sdb.beneficiary.findUnique({ where: { id }, include: { assessments: { orderBy: { date: "asc" } }, logs: { orderBy: { date: "desc" } }, answers: { orderBy: { createdAt: "asc" } } } });
  if (!b) notFound();
  await logAccess(u.id, id, "consultation du dossier");
  const p = unseal<Person>(b.enc);
  const gids = b.groupIds.split(",").filter(Boolean);
  const [members, groups] = await Promise.all([
    db.member.findMany({ where: { archived: false }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
    gids.length ? db.group.findMany({ where: { id: { in: gids } }, select: { id: true, name: true, weekday: true, startTime: true } }) : [],
  ]);
  const all = b.assessments.map((a) => ({ ...a, d: unseal<Assess>(a.enc) }));
  const bilans = all.filter((a) => a.kind !== "PREALABLE");
  const prealable = all.filter((a) => a.kind === "PREALABLE").at(-1);
  const logs = b.logs.map((l) => ({ ...l, d: unseal<Log>(l.enc) }));
  const age = ageAt(p.birthDate ? new Date(p.birthDate) : null);
  const lastQ = [...all].reverse().find((a) => a.d.qaap);
  const qaapYes = lastQ?.d.qaap?.some(Boolean);
  const maxLevel = Math.max(p.limits.loco, p.limits.cere, p.limits.senso);
  const present = logs.filter((l) => l.present).length;
  const filled = b.answers.filter((a) => a.enc).map((a) => ({ ...a, d: unseal<Stored>(a.enc!), q: byCode(a.code) }));
  const pending = b.answers.filter((a) => a.token);
  const codes = [...new Set(filled.map((a) => a.code))];
  const today = parisParts(new Date()).key;
  const doc = (k: string, label: string, extra = "") => <a href={`/api/sport-sante/${b.id}/${k}${extra}`} target="_blank" className="btn-secondary min-h-11 text-sm sm:min-h-9">{label}</a>;
  return (
    <div className="max-w-6xl space-y-6">
      <Back href="/gestion/sport-sante">Sport santé</Back>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{p.firstName} {p.lastName}</h1>
          <p className="text-sm text-slate-500">{[age != null ? `${age} ans` : null, ORIGINS[p.origin ?? ""], p.prescriber && `prescrit par ${p.prescriber}`, b.startAt && `programme depuis le ${date(b.startAt)}`].filter(Boolean).join(", ")}</p>
        </div>
        <Badge className={STATUSES[b.status]?.color ?? ""}>{STATUSES[b.status]?.label}</Badge>
      </header>
      <HdsNotice />
      {(!b.consentAt || qaapYes) && (
        <div role="alert" className="space-y-1 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {!b.consentAt && <p><b>Consentement non enregistré.</b> Faites signer le formulaire de consentement avant de saisir des données de santé.</p>}
          {qaapYes && <p><b>Q-AAP+ : au moins un « oui » ({date(lastQ!.date)}).</b> Avis médical à obtenir avant l&apos;activité, sauf prescription qui le couvre.</p>}
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card title="Évolution des tests">
            {bilans.length ? (
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead><tr className="text-left text-xs text-slate-500"><th className="px-2 py-2 font-medium">Test</th>{bilans.map((a) => <th key={a.id} className="px-2 text-right font-medium">{KINDS[a.kind]}<span className="block font-normal">{date(a.date)}</span></th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {TESTS.filter((t) => bilans.some((a) => a.d.tests[t.k] != null)).map((t) => (
                      <tr key={t.k}>
                        <td className="px-2 py-2">{t.label} <span className="text-xs text-slate-500">({t.unit})</span></td>
                        {bilans.map((a, i) => { const v = a.d.tests[t.k]; const first = bilans[0].d.tests[t.k]; const flag = v != null && t.flag ? t.flag(v, { sex: p.sex, age, height: a.d.height, weight: a.d.weight }) : null; const better = i > 0 && v != null && first != null && v !== first ? (v > first) === t.up : null; return (
                          <td key={a.id} className="px-2 text-right tabular-nums">
                            {v ?? "—"}{better != null && <span className={`ml-1 text-xs ${better ? "text-emerald-700" : "text-rose-700"}`}>{better ? "▲" : "▼"}</span>}
                            {a.d.feel?.[t.k] && <span className="block text-[11px] text-slate-500">{a.d.feel[t.k].toLowerCase()}</span>}
                            {flag && <span className="block text-[11px] font-medium text-amber-800">{flag}</span>}
                          </td>); })}
                      </tr>
                    ))}
                    {bilans.some((a) => bmi(a.d.height, a.d.weight)) && <tr><td className="px-2 py-2">IMC</td>{bilans.map((a) => <td key={a.id} className="px-2 text-right tabular-nums">{bmi(a.d.height, a.d.weight) ?? "—"}</td>)}</tr>}
                    {bilans.some((a) => a.d.pain != null) && <tr><td className="px-2 py-2">Douleur (0-10)</td>{bilans.map((a) => <td key={a.id} className="px-2 text-right tabular-nums">{a.d.pain ?? "—"}</td>)}</tr>}
                  </tbody>
                </table>
                {(() => { const a = bilans[0]; const th = tm6Theory({ sex: p.sex, age, height: a.d.height, weight: a.d.weight }); return th ? <p className="mt-2 px-2 text-xs text-slate-500">Marche de 6 minutes : distance théorique {th.theory} m, limite basse {th.lin} m (équations d&apos;Enright, annexes HAS).</p> : null; })()}
              </div>
            ) : <p className="text-sm text-slate-500">Aucun bilan. Le bilan initial pose le point de départ : questionnaires, mesures et tests.</p>}
            <ul className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs">
              {all.map((a) => (
                <li key={a.id} className="flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1">
                  {KINDS[a.kind]}, {date(a.date)}
                  {a.kind !== "PREALABLE" && <a href={`/api/sport-sante/${b.id}/bilan?a=${a.id}`} target="_blank" className="font-semibold text-link-600 hover:underline">PDF</a>}
                  <form action={deleteAssessment.bind(null, b.id, a.id)}><button className="text-slate-400 hover:text-rose-700" aria-label="Supprimer ce bilan" data-confirm={`Supprimer le ${KINDS[a.kind].toLowerCase()} du ${date(a.date)} ?`}>✕</button></form>
                </li>
              ))}
            </ul>
          </Card>

          <details className="rounded-xl border border-slate-200 bg-white p-4" open={!bilans.length}>
            <summary className="cursor-pointer font-semibold">Saisir un bilan</summary>
            <ActionForm action={addAssessment.bind(null, b.id)} submit="Enregistrer le bilan" reset className="mt-4 space-y-4"><AssessmentFields kinds={KINDS} today={today} /></ActionForm>
          </details>

          <Card title="Questionnaires" className="scroll-mt-6" actions={<Link href="/gestion/sport-sante/questionnaires" className="text-xs text-link-600 hover:underline">Catalogue</Link>}>
            <div id="questionnaires" />
            {codes.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {codes.map((c) => { const rows = filled.filter((a) => a.code === c); const q = rows[0].q; return (
                  <li key={c} className="py-2.5">
                    <b>{q?.title ?? c}</b>
                    <ul className="mt-1 space-y-1">
                      {rows.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-baseline gap-x-3">
                          <span className="w-24 text-slate-500">{date(a.filledAt!)}</span>
                          <span className={a.d.alert ? "font-medium text-rose-700" : ""}>{a.d.total != null && <b className="tabular-nums">{a.d.total}{a.d.unit ? ` ${a.d.unit}` : ""}</b>} {a.d.level}</span>
                          {a.d.detail && <span className="text-xs text-slate-500">{a.d.detail}</span>}
                          <span className="text-xs text-slate-400">{a.d.by === "personne" ? "rempli par la personne" : "rempli au bilan"}</span>
                          <form action={deleteAnswer.bind(null, b.id, a.id)} className="ml-auto"><button className="text-xs text-slate-400 hover:text-rose-700" data-confirm="Supprimer ce questionnaire ?">Supprimer</button></form>
                        </li>
                      ))}
                    </ul>
                  </li>); })}
              </ul>
            ) : <p className="text-sm text-slate-600">Aucun questionnaire rempli.</p>}
            {pending.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
                {pending.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-3"><span className="flex-1">Lien envoyé : {byCode(a.code)?.title ?? a.code} <span className="text-xs text-slate-500">{date(a.createdAt)}</span></span><CopyLink url={`${baseUrl()}/apa/q/${a.token}`} /><form action={deleteAnswer.bind(null, b.id, a.id)}><button className="text-xs text-slate-400 hover:text-rose-700">Annuler</button></form></li>)}
              </ul>
            )}
            <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <div>
                <span className="label">Remplir maintenant, avec la personne</span>
                <div className="flex flex-wrap gap-2">{QUESTIONNAIRES.map((q) => <Link key={q.code} href={`/gestion/sport-sante/${b.id}/q/${q.code}`} className="btn-secondary min-h-11 text-sm sm:min-h-9">{q.short}</Link>)}</div>
              </div>
              <ActionForm action={sendLink.bind(null, b.id)} submit="Créer le lien" small className="flex flex-wrap items-end gap-2">
                <label className="min-w-[12rem] flex-1"><span className="label">Ou l&apos;envoyer à remplir chez soi</span><select name="code" className="input">{QUESTIONNAIRES.filter((q) => q.self).map((q) => <option key={q.code} value={q.code}>{q.title}</option>)}</select></label>
              </ActionForm>
            </div>
          </Card>
          <Card title="Suivi des séances" actions={<span className="text-xs text-slate-500">{present} présence(s){logs.length ? `, assiduité ${Math.round((present / logs.length) * 100)} %` : ""}</span>}>
            <ActionForm action={addLog.bind(null, b.id)} submit="Noter la séance" reset className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <label className="sm:col-span-2"><span className="label">Date</span><input name="date" type="date" defaultValue={today} className="input" /></label>
              <label><span className="label">Présence</span><select name="present" className="input"><option value="oui">Présent</option><option value="non">Absent</option></select></label>
              <label><span className="label">Borg (6-20)</span><input name="borg" inputMode="numeric" className="input" /></label>
              <label><span className="label">Douleur</span><input name="pain" inputMode="numeric" className="input" /></label>
              <label><span className="label">Tolérance</span><select name="tolerance" className="input"><option value="">—</option><option>Bonne</option><option>Moyenne</option><option>Mauvaise</option></select></label>
              <label className="sm:col-span-3"><span className="label">Incident (malaise, douleur, chute…)</span><input name="incident" className="input" /></label>
              <label className="sm:col-span-3"><span className="label">Remarque</span><input name="note" className="input" /></label>
            </ActionForm>
            {logs.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
                {logs.slice(0, 40).map((l) => (
                  <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                    <span className="w-24 tabular-nums text-slate-500">{date(l.date)}</span>
                    {l.present ? <span className="flex-1">{[l.d.borg != null && `Borg ${l.d.borg}`, l.d.pain != null && `douleur ${l.d.pain}/10`, l.d.tolerance && `tolérance ${l.d.tolerance.toLowerCase()}`, l.d.note].filter(Boolean).join(", ") || "présent"}</span> : <span className="flex-1 text-slate-500">absent{l.d.note && `, ${l.d.note}`}</span>}
                    {l.d.incident && <Badge className="bg-rose-100 text-rose-700">{l.d.incident}</Badge>}
                    <form action={deleteLog.bind(null, b.id, l.id)}><button className="text-xs text-slate-400 hover:text-rose-700" aria-label="Supprimer" data-confirm="Supprimer ce suivi ?">✕</button></form>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <details className="rounded-xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer font-semibold">Dossier : identité, prescription, consentement</summary>
            <ActionForm action={updatePerson.bind(null, b.id)} submit="Enregistrer le dossier" className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label><span className="label">Statut</span><select name="status" defaultValue={b.status} className="input">{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
                <label><span className="label">Début du programme</span><input name="startAt" type="date" defaultValue={b.startAt ? parisParts(b.startAt).key : ""} className="input" /></label>
              </div>
              <PersonFields p={p} members={members} memberId={b.memberId} />
            </ActionForm>
            <form action={deleteBeneficiary.bind(null, b.id)} className="mt-4 border-t border-slate-100 pt-3"><button className="text-sm font-semibold text-rose-700 hover:underline" data-confirm={`Effacer définitivement le dossier de ${p.firstName} ${p.lastName}, ses bilans et son suivi ? Cette action est irréversible.`}>Effacer le dossier (droit à l&apos;effacement)</button></form>
          </details>
        </div>

        <aside className="space-y-5">
          <Card title="Créneaux">
            {groups.length ? <ul className="space-y-1 text-sm">{groups.map((g) => <li key={g.id}><Link href={`/gestion/sport-sante/creneaux/${g.id}`} className="text-link-600 hover:underline">{g.name}</Link> <span className="text-slate-500">{WEEKDAYS[g.weekday].toLowerCase()} {g.startTime}</span></li>)}</ul>
              : <p className="text-sm text-slate-600">Aucun créneau. <Link href="/gestion/sport-sante/creneaux" className="text-link-600 hover:underline">Inscrire à un créneau</Link></p>}
          </Card>
          <Card title="Documents">
            <div className="flex flex-wrap gap-2">
              {doc("consentement", "Consentement à signer")}
              {doc("compte-rendu", "Compte rendu au médecin")}
              {doc("attestation", "Attestation de suivi")}
            </div>
            <p className="mt-3 text-xs text-slate-500">PDF à l&apos;en-tête de l&apos;association, à imprimer ou envoyer. Le compte rendu reprend le premier et le dernier bilan, l&apos;assiduité et les incidents.</p>
          </Card>
          <Card title="Questionnaire préalable">
            <p className="text-sm text-slate-600">La personne le remplit chez elle avant le bilan : Q-AAP+, activité, motivation, objectifs. Elle ne voit rien de son dossier.</p>
            {prealable && <p className="mt-2 text-sm"><b>Reçu le {date(prealable.date)}</b>{prealable.d.qaap?.some(Boolean) ? <span className="text-rose-700"> avec au moins un « oui » au Q-AAP+</span> : ""}.</p>}
            {prealable?.d.comment && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{prealable.d.comment}</p>}
            {b.formToken && <div className="mt-3"><CopyLink url={`${baseUrl()}/apa/questionnaire/${b.formToken}`} label="Copier le lien du questionnaire" /></div>}
            <form action={newFormLink.bind(null, b.id)} className="mt-2"><button className="text-xs font-semibold text-slate-500 hover:text-slate-900" data-confirm="Créer un nouveau lien ? L'ancien ne fonctionnera plus.">Nouveau lien</button></form>
          </Card>
          <Card title="Encadrement">
            <ul className="space-y-1 text-sm">{LIMITS.map((l) => <li key={l.k} className="flex justify-between gap-2"><span>{l.label}</span><b>{LEVELS[p.limits[l.k]]}</b></li>)}</ul>
            <p className={`mt-3 text-sm ${maxLevel >= 2 ? "font-medium text-amber-800" : "text-slate-600"}`}>{SUPERVISION[maxLevel]}</p>
          </Card>
          {p.pathologies.map((k) => { const x = PATHOLOGIES[k]; return x && (
            <Card key={k} title={x.label}>
              <p className="text-sm">{x.dose}</p>
              <p className="mt-3 text-xs font-semibold text-slate-500">Précautions</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">{x.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
              <p className="mt-3 text-xs font-semibold text-slate-500">En yoga</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">{x.yoga.map((c) => <li key={c}>{c}</li>)}</ul>
            </Card>); })}
          {(p.treatments || p.contraindications) && <Card title="À garder en tête">{p.contraindications && <p className="text-sm"><b>Contre-indications :</b> {p.contraindications}</p>}{p.treatments && <p className="mt-1 text-sm"><b>Traitements :</b> {p.treatments}</p>}</Card>}
          <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{STOP_SIGNS}</p>
          <p className="text-xs text-slate-500">Repères tirés des fiches HAS (2022-2025) ; les adaptations du yoga en découlent. Q-AAP+ : {QAAP.length} questions du guide HAS.</p>
        </aside>
      </div>
    </div>
  );
}
