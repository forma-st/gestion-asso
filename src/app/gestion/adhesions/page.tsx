import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { currentSeason } from "@/lib/association";
import { date, eur, MEMBERSHIP_STATUSES } from "@/lib/format";
import { parseLines } from "@/lib/memberships";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { proposeRenewals, remindPending } from "./actions";

export const metadata = { title: "Adhésions" };

export default async function Memberships({ searchParams }: { searchParams: Promise<{ s?: string; st?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const cur = await currentSeason();
  const seasons = await db.season.findMany({ orderBy: { start: "desc" } });
  const season = seasons.find((x) => x.id === sp.s) ?? seasons.find((x) => x.preOpen && x.start > (cur?.start ?? new Date(0))) ?? cur;
  if (!season) return <div><PageHeader title="Adhésions" /><p>Créez d&apos;abord une saison dans <Link href="/gestion/reglages" className="text-link-600 underline">Réglages</Link>.</p></div>;
  const st = sp.st ?? "";
  const all = await db.membership.findMany({ where: { seasonId: season.id }, orderBy: { createdAt: "desc" }, include: { member: true, payments: true } });
  const list = st ? all.filter((m) => m.status === st) : all.filter((m) => m.status !== "ANNULEE");
  const count = (k: string) => all.filter((m) => m.status === k).length;
  const paid = all.filter((m) => m.status !== "ANNULEE").flatMap((m) => m.payments).filter((p) => p.paidAt).reduce((a, p) => a + p.amount, 0);
  const expected = all.filter((m) => m.status !== "ANNULEE").reduce((a, m) => a + m.total - m.discount, 0);
  const prev = seasons.find((x) => x.start < season.start);
  const prevCount = prev ? await db.membership.count({ where: { seasonId: prev.id, status: "VALIDEE" } }) : 0;
  const renewed = prev ? await db.membership.count({ where: { seasonId: season.id, status: { not: "ANNULEE" }, member: { memberships: { some: { seasonId: prev.id, status: "VALIDEE" } } } } }) : 0;
  const pill = (k: string, l: string) => <Link href={`?s=${season.id}${k ? `&st=${k}` : ""}`} className={`rounded-full px-3 py-1 text-sm ${st === k ? "bg-brand-600 text-[#fff]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</Link>;
  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title="Adhésions" subtitle={`Saison ${season.label}`} actions={<form className="flex gap-2"><select name="s" defaultValue={season.id} className="input">{seasons.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select><button className="btn-secondary">Voir</button></form>} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-slate-500">Validées</div><div className="text-2xl font-semibold">{count("VALIDEE")}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">En attente / préinscrits</div><div className="text-2xl font-semibold">{count("EN_ATTENTE")} <span className="text-base text-slate-400">/ {count("PREINSCRIPTION")}</span></div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Encaissé / attendu</div><div className="text-2xl font-semibold">{eur(paid)}</div><div className="text-xs text-slate-500">sur {eur(expected)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">Taux de réinscription</div><div className="text-2xl font-semibold">{prevCount ? Math.round((renewed / prevCount) * 100) : 0} %</div><div className="text-xs text-slate-500">{renewed} / {prevCount} de {prev?.label ?? "—"}</div></div>
      </div>

      {prev && (
        <Card title="Campagne de réinscription">
          <p className="mb-3 text-sm text-slate-600">Crée une préinscription pour chaque adhérent de {prev.label} pas encore réinscrit : même tarif, place réservée dans les cours équivalents, et un lien personnel pour confirmer et payer (HelloAsso, chèque ou espèces au prochain cours).</p>
          <div className="flex flex-wrap items-center gap-4">
            <ActionForm action={proposeRenewals.bind(null, season.id)} submit="Lancer les préinscriptions" className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="send" defaultChecked /> envoyer l&apos;e-mail aux adhérents</label></ActionForm>
            <ActionForm action={remindPending.bind(null, season.id)} submit="Relancer préinscrits et impayés" small pendingLabel="Envoi des relances…" confirm="Envoyer un e-mail de relance à toutes les personnes dont l'adhésion n'est pas finalisée ?" className="flex flex-wrap items-center gap-2"><></></ActionForm>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">{pill("", "Toutes")}{pill("PREINSCRIPTION", "Préinscriptions")}{pill("EN_ATTENTE", "En attente")}{pill("VALIDEE", "Validées")}{pill("ANNULEE", "Annulées")}</div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Adhérent</th><th className="px-4 py-2">Formule</th><th className="px-4 py-2">Statut</th><th className="px-4 py-2 text-right">Payé / dû</th><th className="px-4 py-2">Origine</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((m) => { const p = m.payments.filter((x) => x.paidAt).reduce((a, x) => a + x.amount, 0); return (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-2"><Link href={`/gestion/adherents/${m.memberId}`} className="font-medium text-link-600 hover:underline">{m.member.lastName} {m.member.firstName}</Link></td>
                <td className="px-4 py-2 text-slate-600">{parseLines(m.lines).map((l) => l.label).join(" + ") || "—"}</td>
                <td className="px-4 py-2"><Badge className={MEMBERSHIP_STATUSES[m.status].color}>{MEMBERSHIP_STATUSES[m.status].label}</Badge></td>
                <td className="px-4 py-2 text-right tabular-nums">{eur(p)} / {eur(m.total - m.discount)}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{m.source.toLowerCase()} · {date(m.createdAt)}</td>
              </tr>); })}
            {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Aucune adhésion.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
