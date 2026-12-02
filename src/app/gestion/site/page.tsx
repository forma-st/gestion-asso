import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { date } from "@/lib/format";
import { baseUrl } from "@/lib/urls";
import { isHelloAssoConfigured } from "@/lib/helloasso";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { saveAsso } from "../reglages/actions";
import { deleteNews, deletePage, saveNews, savePage, uploadHero } from "./actions";

export const metadata = { title: "Site internet" };
const THEMES = [["#3f6f5e", "#e8b86d", "Sauge et or"], ["#6b4f8a", "#f0b8c8", "Lavande"], ["#b5573b", "#f2c48d", "Terracotta"], ["#2f5d7c", "#9fd3c7", "Océan"], ["#4a4a48", "#d6c3a3", "Galet"]];

export default async function Site() {
  await requireAdmin();
  const [a, pages, news, ha] = await Promise.all([getAsso(), db.page.findMany({ orderBy: { position: "asc" } }), db.news.findMany({ orderBy: { date: "desc" }, take: 20 }), isHelloAssoConfigured()]);
  const B = ({ k, label }: { k: "siteEnabled" | "showPrices" | "showPlanning"; label: string }) => <label className="flex items-center gap-2 text-sm"><input type="hidden" name={`${k}__present`} value="1" /><input type="checkbox" name={k} defaultChecked={a[k]} /> {label}</label>;
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Site internet" subtitle="Le mini-site public : accueil, cours, tarifs, agenda, adhésion en ligne." actions={<a href="/" target="_blank" className="btn-primary">Voir le site </a>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Adresse du site</div><a href={baseUrl()} target="_blank" className="font-medium text-link-600">{baseUrl()}</a><div className="mt-1 text-xs text-slate-500">Un nom de domaine (ex. yoga-monvillage.fr) se branche dans Vercel › Domains.</div></div>
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Adhésion en ligne</div><b>{baseUrl()}/adhesion</b><div className="mt-1 text-xs text-slate-500">Ouverte selon la saison (Réglages › Saisons).</div></div>
        <div className="card p-4 text-sm"><div className="text-xs text-slate-500">Paiement en ligne</div>{ha ? <b className="text-emerald-700">HelloAsso connecté ✓</b> : <b className="text-amber-700">HelloAsso non configuré</b>}<div className="mt-1 text-xs text-slate-500">{ha ? `Notifications : ${baseUrl()}/api/helloasso/webhook` : "Identifiants API HelloAsso à ajouter (voir guide)."}</div></div>
      </div>
      <Card title="Apparence">
        <ActionForm action={saveAsso} submit="Enregistrer">
          <div className="flex flex-wrap gap-2">{THEMES.map(([c, ac, l]) => <span key={l} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs"><span className="h-4 w-4 rounded-full" style={{ background: c }} /><span className="h-4 w-4 rounded-full" style={{ background: ac }} />{l} <code className="text-xs text-slate-400">{c} {ac}</code></span>)}</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label><span className="label">Couleur principale</span><input name="siteColor" type="color" defaultValue={a.siteColor} className="input h-10 p-1" /></label>
            <label><span className="label">Couleur d&apos;accent</span><input name="siteAccent" type="color" defaultValue={a.siteAccent} className="input h-10 p-1" /></label>
            <label><span className="label">Nom court (menu)</span><input name="shortName" defaultValue={a.shortName} className="input" /></label>
            <label className="sm:col-span-3"><span className="label">Grand titre d&apos;accueil</span><input name="heroTitle" defaultValue={a.heroTitle} className="input" /></label>
            <label className="sm:col-span-3"><span className="label">Texte d&apos;accueil</span><textarea name="heroText" rows={2} defaultValue={a.heroText} className="input" /></label>
            <label><span className="label">Slogan (pied de page)</span><input name="tagline" defaultValue={a.tagline} className="input" /></label>
            <label><span className="label">Instagram (lien)</span><input name="instagram" defaultValue={a.instagram} className="input" /></label>
            <label><span className="label">Facebook (lien)</span><input name="facebook" defaultValue={a.facebook} className="input" /></label>
            <label className="sm:col-span-3"><span className="label">Image d&apos;accueil (lien, ou envoyez-la ci-dessous)</span><input name="heroImage" defaultValue={a.heroImage} className="input" /></label>
          </div>
          <div className="flex flex-wrap gap-4"><B k="siteEnabled" label="Site en ligne" /><B k="showPlanning" label="Afficher le planning des cours" /><B k="showPrices" label="Afficher les tarifs" /></div>
        </ActionForm>
        <ActionForm action={uploadHero} submit="Envoyer l'image" small className="mt-4 flex flex-wrap items-center gap-2"><input name="hero" type="file" accept="image/*" className="input max-w-xs" /></ActionForm>
      </Card>
      <Card title="Actualités">
        <ul className="mb-3 divide-y divide-slate-100 text-sm">{news.map((n) => <li key={n.id} className="flex items-center gap-3 py-1.5"><span className="text-xs text-slate-500">{date(n.date)}</span><span className="flex-1">{n.title}{!n.published && " (brouillon)"}</span><form action={deleteNews.bind(null, n.id)}><button data-confirm="Supprimer cette actualité ?" className="text-xs text-slate-400 hover:text-rose-600">✕</button></form></li>)}</ul>
        <ActionForm action={saveNews.bind(null, null)} submit="Publier" reset className="grid gap-2"><input name="title" placeholder="Titre : reprise des cours le 9 septembre !" className="input" /><textarea name="body" rows={3} placeholder="Texte…" className="input" /><div className="flex flex-wrap items-center gap-3"><input name="image" type="file" accept="image/*" className="input max-w-xs" /><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked /> publier</label></div></ActionForm>
      </Card>
      <Card title="Pages">
        <p className="mb-3 text-xs text-slate-500">Texte simple : une ligne vide entre les paragraphes, « ## » pour un sous-titre, « - » pour une liste. Idées : Le yoga, L&apos;équipe, Questions fréquentes, Stages.</p>
        <div className="space-y-2">{pages.map((p) => <details key={p.id} className="rounded-xl ring-1 ring-slate-200"><summary className="cursor-pointer px-3 py-2 text-sm font-medium">{p.title} <span className="text-xs text-slate-400">/p/{p.slug}{p.published ? "" : " · masquée"}</span></summary><div className="border-t border-slate-100 p-3"><PageForm p={p} /><form action={deletePage.bind(null, p.id)} className="mt-2"><button data-confirm="Supprimer cette page du site ?" className="text-xs text-rose-600">Supprimer la page</button></form></div></details>)}</div>
        <details className="mt-3"><summary className="cursor-pointer text-sm text-link-600">+ Nouvelle page</summary><div className="mt-2"><PageForm /></div></details>
      </Card>
    </div>
  );
}

function PageForm({ p }: { p?: { id: string; title: string; slug: string; body: string; position: number; published: boolean } }) {
  return (
    <ActionForm action={savePage.bind(null, p?.id ?? null)} submit="Enregistrer" reset={!p} className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-3"><input name="title" defaultValue={p?.title} placeholder="Titre" className="input" /><input name="slug" defaultValue={p?.slug} placeholder="adresse (auto)" className="input" /><input name="position" type="number" defaultValue={p?.position ?? 0} className="input" /></div>
      <textarea name="body" rows={8} defaultValue={p?.body} className="input font-mono text-xs" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={p?.published ?? true} /> visible dans le menu du site</label>
    </ActionForm>
  );
}
