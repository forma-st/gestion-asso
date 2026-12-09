import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { date, eur, PAYMENT_METHODS } from "@/lib/format";
import { baseUrl } from "@/lib/urls";
import { GIFT_STATUSES, isExpired } from "@/lib/gifts";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { TemplateFields } from "./TemplateFields";
import { saveTemplate, sellGift, toggleTemplate } from "./actions";

export const metadata = { title: "Bons cadeaux" };

export default async function Gifts({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const me = await requireStaff();
  const admin = me.role === "ADMIN";
  const { f = "" } = await searchParams;
  const [cards, templates, groups, requests] = await Promise.all([
    db.giftCard.findMany({ where: f === "attente" ? { status: "EN_ATTENTE" } : f === "valables" ? { status: "ACTIF" } : f === "termines" ? { status: { in: ["UTILISE", "ANNULE"] } } : f === "demandes" ? { bookings: { some: { status: "DEMANDE" } } } : {}, orderBy: { createdAt: "desc" }, take: 200, include: { bookings: { where: { status: { in: ["DEMANDE", "CONFIRME"] } }, orderBy: { createdAt: "desc" }, take: 1 } } }),
    db.giftTemplate.findMany({ orderBy: [{ active: "desc" }, { position: "asc" }, { price: "asc" }], include: { _count: { select: { cards: true } } } }),
    db.group.findMany({ where: { active: true, season: { end: { gte: new Date() } } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { id: true, name: true } }),
    db.giftBooking.count({ where: { status: "DEMANDE" } }),
  ]);
  const tab = (k: string, l: string) => <Link href={`?f=${k}`} className={`rounded-full px-3 py-1.5 text-sm ${f === k ? "bg-brand-600 text-[#fff]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</Link>;
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Bons cadeaux" subtitle="Cours d'essai, cartes de séances, cours particuliers à offrir : le bénéficiaire choisit ensuite sa séance en ligne." actions={<><CopyLink url={`${baseUrl()}/cadeau`} label="Lien de la boutique" /><a href="/cadeau" target="_blank" className="btn-secondary">Voir la boutique ↗</a></>} />
      {requests > 0 && <Link href="?f=demandes" className="block rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">{requests} demande(s) de rendez-vous à fixer →</Link>}
      <div className="flex flex-wrap gap-2">{tab("", "Tous")}{tab("attente", "À encaisser")}{tab("valables", "Valables")}{tab("termines", "Utilisés / annulés")}</div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase"><tr><th className="px-4 py-2">Code</th><th className="px-4 py-2">Bon</th><th className="px-4 py-2">Pour / de</th><th className="px-4 py-2">Séance</th><th className="px-4 py-2 text-right">Montant</th><th className="px-4 py-2">Statut</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {cards.map((g) => { const b = g.bookings[0]; return (
              <tr key={g.id} className="hover:bg-slate-50">
                <td className="px-4 py-2"><Link href={`/gestion/bons-cadeaux/${g.id}`} className="font-mono font-medium text-link-600 hover:underline">{g.code}</Link></td>
                <td className="px-4 py-2">{g.title}{g.sessions > 1 && <span className="text-xs text-slate-500"> · {g.used}/{g.sessions}</span>}</td>
                <td className="px-4 py-2">{g.recipientName} <span className="text-xs text-slate-500">de {g.buyerName}</span></td>
                <td className="px-4 py-2 text-xs">{b?.start ? <span className="text-sky-700">le {date(b.start)}</span> : b ? <span className="text-amber-700">à fixer</span> : <span className="text-slate-500">jusqu&apos;au {date(g.expiresAt)}</span>}</td>
                <td className="px-4 py-2 text-right tabular-nums">{eur(g.amount)}</td>
                <td className="px-4 py-2">{g.status === "ACTIF" && isExpired(g) ? <Badge className="bg-rose-100 text-rose-700">Expiré</Badge> : <Badge className={GIFT_STATUSES[g.status].color}>{GIFT_STATUSES[g.status].label}</Badge>}</td>
              </tr>); })}
            {!cards.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Aucun bon pour l&apos;instant. Partagez le lien de la boutique, ou vendez-en un ci-dessous.</td></tr>}
          </tbody>
        </table>
      </div>
      {admin && (
        <div className="grid gap-5 2xl:grid-cols-2">
          <Card title="Vendre un bon au bureau">
            {templates.some((t) => t.active) ? (
              <ActionForm action={sellGift} submit="Créer le bon" className="grid gap-2 sm:grid-cols-2">
                <label className="sm:col-span-2"><span className="label">Modèle</span><select name="templateId" className="input">{templates.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.emoji} {t.title} — {eur(t.price)}</option>)}</select></label>
                <label><span className="label">Acheteur *</span><input name="buyerName" required className="input" /></label>
                <label><span className="label">E-mail *</span><input name="buyerEmail" type="email" required className="input" /></label>
                <label><span className="label">Bénéficiaire *</span><input name="recipientName" required className="input" /></label>
                <label><span className="label">Son e-mail</span><input name="recipientEmail" type="email" className="input" /></label>
                <label><span className="label">Règlement</span><select name="method" className="input"><option value="">pas encore réglé</option>{["CHEQUE", "ESPECES", "VIREMENT", "CHEQUES_VACANCES"].map((k) => <option key={k} value={k}>{PAYMENT_METHODS[k]}</option>)}</select></label>
                <label><span className="label">N° de chèque</span><input name="reference" className="input" /></label>
                <label><span className="label">Envoyer à</span><select name="sendTo" className="input"><option value="ACHETEUR">l&apos;acheteur</option><option value="BENEFICIAIRE">le bénéficiaire</option></select></label>
                <label><span className="label">Petit mot</span><input name="message" className="input" /></label>
              </ActionForm>
            ) : <p className="text-sm text-slate-500">Créez d&apos;abord un modèle.</p>}
          </Card>
          <Card title="Modèles proposés">
            <ul className="space-y-2">{templates.map((t) => (
              <li key={t.id}><details className={`rounded-xl ring-1 ring-slate-200 ${t.active ? "" : "opacity-60"}`}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm"><span aria-hidden>{t.emoji}</span><b className="flex-1">{t.title}</b><span className="text-xs text-slate-500">{t.sessions > 1 ? `${t.sessions} séances · ` : ""}{t.mode === "COURS" ? "séance au choix" : "sur rendez-vous"} · {t._count.cards} vendu(s)</span><b className="tabular-nums">{eur(t.price)}</b></summary>
                <div className="space-y-2 border-t border-slate-100 p-3"><ActionForm action={saveTemplate.bind(null, t.id)} submit="Enregistrer" small><TemplateFields t={t} groups={groups} /></ActionForm><form action={toggleTemplate.bind(null, t.id)}><button className="text-xs text-slate-500 hover:underline">{t.active ? "Masquer de la boutique" : "Proposer à nouveau"}</button></form></div>
              </details></li>))}</ul>
            <details className="mt-3" open={!templates.length}><summary className="cursor-pointer text-sm text-link-600">+ Nouveau modèle</summary><div className="mt-2"><ActionForm action={saveTemplate.bind(null, null)} submit="Créer" reset><TemplateFields groups={groups} /></ActionForm></div></details>
          </Card>
        </div>
      )}
    </div>
  );
}
