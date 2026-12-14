import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { longDate, parisParts } from "@/lib/format";
import { isPdf, scanList, visionReady } from "@/lib/plans";
import { Back, Card } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/components/PrintButton";
import { SignaturePad } from "@/components/SignaturePad";
import { Cropper, ScanPicker } from "../ScanTools";
import { addItem, addScans, deleteItem, deletePlan, duplicatePlan, itemToLibrary, moveItem, recognize, removeScan, setItemImage, updateItem, updatePlan } from "../actions";

export const metadata = { title: "Fiche de séance" };

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff();
  const { id } = await params;
  const p = await db.sessionPlan.findUnique({ where: { id }, include: { group: { select: { name: true } }, author: { select: { name: true } }, items: { orderBy: { position: "asc" } } } });
  if (!p || (u.role !== "ADMIN" && p.authorId !== u.id)) notFound();
  const [groups, postures] = await Promise.all([
    db.group.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.posture.findMany({ orderBy: { name: "asc" }, select: { name: true, sanskrit: true } }),
  ]);
  const scans = scanList(p.scans), images = scans.filter((x) => !isPdf(x));
  const small = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:min-h-9 sm:min-w-9";
  return (
    <div className="max-w-6xl space-y-5">
      <div className="print:hidden"><Back href="/gestion/fiches">Fiches de séance</Back></div>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{p.title}</h1>
          <p className="text-sm text-slate-500">{longDate(p.date)}{p.group && `, ${p.group.name}`}{p.sequence && `, cycle « ${p.sequence} »`}{u.role === "ADMIN" && `, par ${p.author.name}`}</p>
          {p.theme && <p className="mt-1 text-sm">Intention : {p.theme}</p>}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <form action={duplicatePlan.bind(null, p.id)}><button className="btn-secondary">Refaire cette séance</button></form>
          <PrintButton />
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Déroulé" className="space-y-3">
          {p.items.length ? (
            <ol className="space-y-2 print:grid print:grid-cols-3 print:gap-3 print:space-y-0">
              {p.items.map((it, i) => (
                <li key={it.id} className="@container rounded-xl border border-slate-200 bg-white p-3 print:break-inside-avoid">
                  <div className="flex gap-3">
                    <span className="w-6 shrink-0 pt-1 text-right text-sm font-semibold tabular-nums text-slate-400">{i + 1}</span>
                    {it.imageUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={it.imageUrl} alt={`Dessin : ${it.label}`} className="h-20 w-20 shrink-0 rounded-lg bg-slate-50 object-contain p-1" />
                      : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 text-center text-[11px] text-slate-400 print:hidden">sans dessin</span>}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{it.label}{it.duration && <span className="ml-2 text-sm font-normal text-slate-500">{it.duration}</span>}</p>
                      {it.notes && <p className="mt-0.5 whitespace-pre-line text-sm text-slate-600">{it.notes}</p>}
                      {!it.postureId && <form action={itemToLibrary.bind(null, it.id)} className="print:hidden"><button className="mt-1 text-xs font-semibold text-link-600 hover:underline">Garder dans la bibliothèque</button></form>}
                    </div>
                    <div className="flex shrink-0 flex-col print:hidden">
                      <form action={moveItem.bind(null, it.id, -1)}><button className={small} disabled={i === 0} aria-label="Monter">↑</button></form>
                      <form action={moveItem.bind(null, it.id, 1)}><button className={small} disabled={i === p.items.length - 1} aria-label="Descendre">↓</button></form>
                    </div>
                  </div>
                  <details className="mt-2 print:hidden">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-600 sm:min-h-8 sm:text-xs">Modifier, dessiner</summary>
                    <div className="mt-2 grid gap-4 @xl:grid-cols-2">
                      <div>
                        <ActionForm action={updateItem.bind(null, it.id)} submit="Enregistrer" className="grid gap-2">
                          <label><span className="label">Nom</span><input name="label" defaultValue={it.label} className="input" /></label>
                          <label><span className="label">Durée</span><input name="duration" defaultValue={it.duration ?? ""} className="input" placeholder="5 respirations, 2 min" /></label>
                          <label><span className="label">Consignes, variantes</span><textarea name="notes" defaultValue={it.notes ?? ""} rows={3} className="input" /></label>
                        </ActionForm>
                        <form action={deleteItem.bind(null, it.id)} className="mt-3"><button className="min-h-11 text-sm font-semibold text-rose-700 hover:underline sm:min-h-0" data-confirm={`Retirer « ${it.label} » de la séance ?`}>Retirer de la séance</button></form>
                      </div>
                      <div className="space-y-3">
                        {images.length > 0 && (
                          <details open={!!it.crop}>
                            <summary className="cursor-pointer text-sm font-semibold">Découper dans le scan</summary>
                            <ActionForm action={setItemImage.bind(null, it.id)} submit="Utiliser ce dessin" className="mt-2 space-y-2"><Cropper scans={images} crop={it.crop} /></ActionForm>
                          </details>
                        )}
                        <details>
                          <summary className="cursor-pointer text-sm font-semibold">Dessiner au stylet</summary>
                          <ActionForm action={setItemImage.bind(null, it.id)} submit="Utiliser ce dessin" className="mt-2 space-y-2"><SignaturePad name="image" tall hint="Dessinez la posture au doigt ou au stylet" /></ActionForm>
                        </details>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          ) : <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Le déroulé est vide. {scans.length && visionReady() ? "Lisez la fiche scannée, ou ajoutez les postures une à une." : "Ajoutez les postures une à une : la bibliothèque propose les noms et reprend leurs dessins."}</p>}

          <Card title="Ajouter au déroulé" className="print:hidden">
            <ActionForm action={addItem.bind(null, p.id)} submit="Ajouter" reset className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <label><span className="label">Posture ou exercice</span><input name="label" list="postures" className="input" placeholder="Commencez à taper : chien, cobra, respiration…" autoComplete="off" /></label>
              <label><span className="label">Durée</span><input name="duration" className="input" placeholder="5 respirations" /></label>
              <label className="sm:col-span-2"><span className="label">Consignes (facultatif)</span><input name="notes" className="input" /></label>
              <datalist id="postures">{postures.map((x) => <option key={x.name} value={x.name}>{x.sanskrit ?? ""}</option>)}</datalist>
            </ActionForm>
          </Card>
          {p.notes && <p className="hidden whitespace-pre-line text-sm print:block">{p.notes}</p>}
        </section>

        <aside className="space-y-5 print:hidden">
          <Card title="Fiche scannée">
            {scans.length ? (
              <ul className="grid grid-cols-3 gap-2">
                {scans.map((x, i) => (
                  <li key={x} className="relative">
                    <a href={x} target="_blank" className="block">
                      {isPdf(x) ? <span className="flex aspect-[3/4] items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600">PDF {i + 1}</span>
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src={x} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full rounded-md border border-slate-200 object-cover" />}
                    </a>
                    <form action={removeScan.bind(null, p.id, x)}><button className="mt-1 text-xs text-slate-500 hover:text-rose-700" data-confirm="Supprimer cette page scannée ?">Supprimer</button></form>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">Aucune page scannée.</p>}
            <ActionForm action={addScans.bind(null, p.id)} submit="Ajouter les pages" small className="mt-3 space-y-2"><ScanPicker /></ActionForm>
            {scans.length > 0 && (visionReady()
              ? <ActionForm action={recognize.bind(null, p.id)} submit={p.recognized ? "Relire la fiche" : "Lire la fiche"} pendingLabel="Lecture en cours…" small className="mt-3 border-t border-slate-100 pt-3">{null}</ActionForm>
              : <p className="mt-3 text-xs text-slate-500">Lecture automatique désactivée (clé ANTHROPIC_API_KEY absente).</p>)}
            {p.recognized && <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">Texte lu sur la fiche</summary><p className="mt-2 whitespace-pre-line text-sm text-slate-600">{p.recognized}</p></details>}
          </Card>

          <Card title="Informations">
            <ActionForm action={updatePlan.bind(null, p.id)} submit="Enregistrer" className="grid gap-2">
              <label><span className="label">Intitulé</span><input name="title" defaultValue={p.title} className="input" /></label>
              <label><span className="label">Date du cours</span><input name="date" type="date" defaultValue={parisParts(p.date).key} className="input" /></label>
              <label><span className="label">Cours</span><select name="groupId" defaultValue={p.groupId ?? ""} className="input"><option value="">Hors cours régulier</option>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label><span className="label">Cycle ou séquence</span><input name="sequence" defaultValue={p.sequence ?? ""} className="input" /></label>
              <label><span className="label">Intention, thème</span><input name="theme" defaultValue={p.theme ?? ""} className="input" /></label>
              <label><span className="label">Notes</span><textarea name="notes" defaultValue={p.notes ?? ""} rows={3} className="input" /></label>
            </ActionForm>
            <form action={deletePlan.bind(null, p.id)} className="mt-3 border-t border-slate-100 pt-3"><button className="min-h-11 text-sm font-semibold text-rose-700 hover:underline sm:min-h-0" data-confirm="Supprimer cette fiche et ses scans ? Cette action est définitive.">Supprimer la fiche</button></form>
          </Card>
          <p className="text-xs text-slate-500"><Link href="/gestion/fiches/postures" className="font-semibold text-link-600 hover:underline">Bibliothèque de postures</Link> : les dessins gardés s&apos;ajoutent tout seuls quand vous reprenez une posture.</p>
        </aside>
      </div>
    </div>
  );
}
