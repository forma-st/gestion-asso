import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { Back, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { deletePosture, savePosture } from "../actions";

export const metadata = { title: "Bibliothèque de postures" };
const FAMILIES: Record<string, string> = { DEBOUT: "Debout", ASSISE: "Assises", ALLONGEE: "Allongées", INVERSION: "Inversions", TORSION: "Torsions", RESPIRATION: "Respirations", RELAXATION: "Relaxation", AUTRE: "Autres" };

function Fields({ p }: { p?: { name: string; sanskrit: string | null; family: string; cues: string | null; cautions: string | null } }) {
  return (
    <>
      <label><span className="label">Nom</span><input name="name" defaultValue={p?.name} className="input" placeholder="Chien tête en bas" /></label>
      <label><span className="label">Nom sanskrit</span><input name="sanskrit" defaultValue={p?.sanskrit ?? ""} className="input" placeholder="Adho Mukha Svanasana" /></label>
      <label><span className="label">Famille</span><select name="family" defaultValue={p?.family ?? "AUTRE"} className="input">{Object.entries(FAMILIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><span className="label">Photo ou dessin existant</span><input name="photo" type="file" accept="image/*" className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Consignes</span><textarea name="cues" defaultValue={p?.cues ?? ""} rows={2} className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Précautions, contre-indications</span><textarea name="cautions" defaultValue={p?.cautions ?? ""} rows={2} className="input" placeholder="Hypertension : pas de maintien prolongé tête en bas" /></label>
      <div className="sm:col-span-2"><span className="label">Ou dessinez-la</span><SignaturePad name="sketch" tall hint="Dessinez la posture au doigt ou au stylet" /></div>
    </>
  );
}

export default async function Postures({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireStaff();
  const { q = "" } = await searchParams;
  const list = await db.posture.findMany({ where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sanskrit: { contains: q, mode: "insensitive" } }] } : {}, orderBy: { name: "asc" }, include: { _count: { select: { items: true } } } });
  const fams = Object.keys(FAMILIES).filter((f) => list.some((p) => p.family === f));
  return (
    <div className="max-w-5xl space-y-6">
      <Back href="/gestion/fiches">Fiches de séance</Back>
      <PageHeader title="Bibliothèque de postures" subtitle="Chaque posture garde son dessin et ses consignes : ajoutée à une séance, elle arrive déjà illustrée. Partagée entre les intervenants." />
      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">Ajouter une posture</summary>
        <ActionForm action={savePosture.bind(null, null)} submit="Ajouter à la bibliothèque" reset className="mt-3 grid gap-3 sm:grid-cols-2"><Fields /></ActionForm>
      </details>
      <form className="flex gap-2"><input name="q" defaultValue={q} className="input max-w-sm" placeholder="Rechercher un nom, français ou sanskrit" /><button className="btn-secondary">Rechercher</button></form>
      {list.length ? fams.map((f) => (
        <Card key={f} title={FAMILIES[f]}>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.filter((p) => p.family === f).map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex gap-3">
                  {p.imageUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={p.imageUrl} alt={`Dessin : ${p.name}`} className="h-20 w-20 shrink-0 rounded-lg bg-slate-50 object-contain p-1" />
                    : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 text-[11px] text-slate-400">sans dessin</span>}
                  <div className="min-w-0">
                    <p className="font-semibold">{p.name}</p>
                    {p.sanskrit && <p className="text-sm italic text-slate-500">{p.sanskrit}</p>}
                    <p className="mt-1 text-xs text-slate-500">{p._count.items ? `Dans ${p._count.items} séance(s)` : "Pas encore utilisée"}</p>
                  </div>
                </div>
                {p.cautions && <p className="mt-2 text-xs text-amber-800">{p.cautions}</p>}
                <details className="mt-2">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-600 sm:min-h-8 sm:text-xs">Modifier</summary>
                  <ActionForm action={savePosture.bind(null, p.id)} submit="Enregistrer" className="mt-2 grid gap-2"><Fields p={p} /></ActionForm>
                  {u.role === "ADMIN" && <form action={deletePosture.bind(null, p.id)} className="mt-2"><button className="text-sm font-semibold text-rose-700 hover:underline" data-confirm={`Supprimer « ${p.name} » de la bibliothèque ? Les séances gardent leur dessin.`}>Supprimer</button></form>}
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )) : <Empty>{q ? "Aucune posture ne correspond." : "La bibliothèque est vide : ajoutez une posture, ou gardez celles de vos fiches."}</Empty>}
    </div>
  );
}
