import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { date, parisParts } from "@/lib/format";
import { type Person, ORIGINS, PATHOLOGIES, STATUSES, logAccess, sdb, unseal } from "@/lib/sante";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { HdsNotice, PersonFields } from "./parts";
import { addLogs, createBeneficiary, handleInquiry, setAccess, setSiteTab } from "./actions";

export const metadata = { title: "Sport santé" };
const months = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };

export default async function SportSante() {
  const u = await requireStaff();
  const tab = (await db.setting.findUnique({ where: { key: "site:sportSante" } }))?.value === "1";
  const staff = u.role === "ADMIN" ? await db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, santeAccess: true } }) : [];
  const access = u.role === "ADMIN" && (
    <Card title="Accès et site">
      <p className="mb-3 text-sm text-slate-600">Les données de santé sont réservées aux encadrants qui suivent les personnes. Le bureau n&apos;y a pas accès d&apos;office, il ouvre l&apos;accès ici. Chaque consultation est enregistrée.</p>
      <ul className="divide-y divide-slate-100">
        {staff.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span><b>{x.name}</b> <span className="text-slate-500">{x.role === "ADMIN" ? "bureau" : "intervenant"}</span></span>
            <form action={setAccess.bind(null, x.id, !x.santeAccess)}>
              <button className={x.santeAccess ? "btn-secondary min-h-11 text-sm sm:min-h-9" : "btn-primary min-h-11 text-sm sm:min-h-9"} data-confirm={x.santeAccess ? `Retirer l'accès aux dossiers à ${x.name} ?` : `Donner à ${x.name} l'accès aux données de santé des personnes suivies ?`}>{x.santeAccess ? "Retirer l'accès" : "Donner l'accès"}</button>
            </form>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
        <span>Onglet « Sport santé » sur le site de l&apos;association : <b>{tab ? "affiché" : "masqué"}</b>. Le site dédié reste à l&apos;adresse /apa.</span>
        <form action={setSiteTab.bind(null, !tab)}><button className="btn-secondary min-h-11 text-sm sm:min-h-9">{tab ? "Masquer l'onglet" : "Afficher l'onglet"}</button></form>
      </div>
    </Card>
  );
  if (!u.santeAccess) return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Sport santé" subtitle="Suivi individuel des personnes en activité physique adaptée : bilans, tests, séances, comptes rendus au médecin." />
      <HdsNotice />
      {access}
    </div>
  );

  await logAccess(u.id, null, "liste des dossiers");
  const [rows, inquiries, members] = await Promise.all([
    sdb.beneficiary.findMany({ orderBy: { updatedAt: "desc" }, include: { assessments: { select: { kind: true, enc: false } }, _count: { select: { logs: { where: { present: true } } } } } }),
    sdb.inquiry.findMany({ where: { handled: false }, orderBy: { createdAt: "desc" } }),
    db.member.findMany({ where: { archived: false }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
  ]);
  const list = rows.map((b) => ({ ...b, p: unseal<Person>(b.enc) })).sort((a, b) => a.p.lastName.localeCompare(b.p.lastName));
  const now = new Date();
  const due = (b: (typeof list)[number]) => {
    if (b.status === "BILAN" || (b.status === "CONTACT" && !b.assessments.some((a) => a.kind === "INITIAL"))) return "Bilan initial";
    if (b.status !== "EN_COURS" || !b.startAt) return null;
    if (now > months(b.startAt, 3) && !b.assessments.some((a) => a.kind === "M3")) return "Bilan à 3 mois";
    if (now > months(b.startAt, 6) && !b.assessments.some((a) => a.kind === "M6")) return "Bilan à 6 mois";
    return null;
  };
  const active = list.filter((b) => b.status === "EN_COURS");
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Sport santé" subtitle="Suivi individuel en activité physique adaptée : bilans, tests, séances et comptes rendus au médecin prescripteur."
        actions={<Link href="/apa" className="btn-secondary" target="_blank">Site sport santé</Link>} />
      <HdsNotice />

      {inquiries.length > 0 && (
        <Card title={`Demandes reçues par le site (${inquiries.length})`}>
          <ul className="divide-y divide-slate-100">
            {inquiries.map((q) => { const d = unseal<{ firstName: string; lastName: string; phone?: string; email?: string; origin?: string; message?: string }>(q.enc); return (
              <li key={q.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                <div className="min-w-[14rem] flex-1">
                  <b>{d.firstName} {d.lastName}</b> <span className="text-slate-500">{date(q.createdAt)}{d.origin && `, ${ORIGINS[d.origin] ?? d.origin}`}</span>
                  <p className="text-slate-600">{[d.phone, d.email].filter(Boolean).join(", ")}</p>
                  {d.message && <p className="mt-1 whitespace-pre-line text-slate-600">{d.message}</p>}
                </div>
                <form action={handleInquiry.bind(null, q.id, true)}><button className="btn-primary min-h-11 text-sm sm:min-h-9">Ouvrir un dossier</button></form>
                <form action={handleInquiry.bind(null, q.id, false)}><button className="btn-secondary min-h-11 text-sm sm:min-h-9">Classer</button></form>
              </li>); })}
          </ul>
        </Card>
      )}

      <Card title={`Personnes suivies (${list.length})`}>
        {list.length ? (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="px-2 py-2 font-medium">Personne</th><th className="px-2 font-medium">Statut</th><th className="px-2 font-medium">Repères</th><th className="px-2 text-right font-medium">Séances</th><th className="px-2 font-medium">À faire</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((b) => { const todo = due(b); return (
                  <tr key={b.id}>
                    <td className="px-2 py-2.5"><Link href={`/gestion/sport-sante/${b.id}`} className="font-semibold text-link-600 hover:underline">{b.p.lastName.toUpperCase()} {b.p.firstName}</Link><span className="block text-xs text-slate-500">{ORIGINS[b.p.origin ?? ""] ?? ""}{b.startAt && `, depuis le ${date(b.startAt)}`}</span></td>
                    <td className="px-2"><Badge className={STATUSES[b.status]?.color ?? ""}>{STATUSES[b.status]?.label ?? b.status}</Badge></td>
                    <td className="px-2 text-xs text-slate-600">{b.p.pathologies.map((k) => PATHOLOGIES[k]?.label).filter(Boolean).join(", ") || "—"}</td>
                    <td className="px-2 text-right tabular-nums">{b._count.logs}</td>
                    <td className="px-2 text-xs">{!b.consentAt ? <Badge className="bg-rose-100 text-rose-700">consentement manquant</Badge> : todo ? <Badge className="bg-amber-100 text-amber-800">{todo}</Badge> : null}</td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        ) : <Empty>Aucun dossier. Ouvrez-en un ci-dessous, ou à partir d&apos;une demande reçue par le site.</Empty>}
      </Card>

      {active.length > 0 && (
        <Card title="Séance collective" actions={<span className="text-xs text-slate-500">Présence, effort perçu (Borg 6-20), douleur (0-10)</span>}>
          <ActionForm action={addLogs} submit="Enregistrer la séance" reset className="space-y-3">
            <label className="block max-w-xs"><span className="label">Date</span><input name="date" type="date" defaultValue={parisParts(now).key} className="input" /></label>
            <ul className="divide-y divide-slate-100">
              {active.map((b) => (
                <li key={b.id} className="grid items-center gap-2 py-2 text-sm sm:grid-cols-[12rem_auto_5rem_5rem_9rem_minmax(0,1fr)]">
                  <input type="hidden" name="ids" value={b.id} />
                  <b>{b.p.firstName} {b.p.lastName}</b>
                  <span className="flex gap-3">
                    <label className="flex min-h-11 items-center gap-1"><input type="radio" name={`${b.id}_present`} value="oui" /> présent</label>
                    <label className="flex min-h-11 items-center gap-1"><input type="radio" name={`${b.id}_present`} value="non" /> absent</label>
                  </span>
                  <input name={`${b.id}_borg`} inputMode="numeric" className="input" placeholder="Borg" aria-label={`Effort perçu, ${b.p.firstName}`} />
                  <input name={`${b.id}_pain`} inputMode="numeric" className="input" placeholder="Douleur" aria-label={`Douleur, ${b.p.firstName}`} />
                  <select name={`${b.id}_tolerance`} className="input" aria-label={`Tolérance, ${b.p.firstName}`}><option value="">Tolérance</option><option>Bonne</option><option>Moyenne</option><option>Mauvaise</option></select>
                  <input name={`${b.id}_incident`} className="input" placeholder="Incident, remarque" aria-label={`Incident, ${b.p.firstName}`} />
                </li>
              ))}
            </ul>
          </ActionForm>
        </Card>
      )}

      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">Ouvrir un dossier</summary>
        <ActionForm action={createBeneficiary} submit="Créer le dossier" className="mt-4 space-y-4"><PersonFields members={members} /></ActionForm>
      </details>
      {access}
    </div>
  );
}
