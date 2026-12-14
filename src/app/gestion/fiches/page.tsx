import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { date, parisParts } from "@/lib/format";
import { scanList, visionReady } from "@/lib/plans";
import { Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { ScanPicker } from "./ScanTools";
import { createPlan } from "./actions";

export const metadata = { title: "Fiches de séance" };
const month = (d: Date) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(d);

export default async function Fiches({ searchParams }: { searchParams: Promise<{ q?: string; g?: string; c?: string }> }) {
  const u = await requireStaff();
  const { q = "", g = "", c = "" } = await searchParams;
  const mine = u.role === "ADMIN" ? {} : { authorId: u.id };
  const text = q.trim();
  const [plans, groups, cycles] = await Promise.all([
    db.sessionPlan.findMany({
      where: { ...mine, ...(g ? { groupId: g } : {}), ...(c ? { sequence: c } : {}),
        ...(text ? { OR: [{ title: { contains: text, mode: "insensitive" } }, { sequence: { contains: text, mode: "insensitive" } }, { theme: { contains: text, mode: "insensitive" } }, { recognized: { contains: text, mode: "insensitive" } }, { items: { some: { label: { contains: text, mode: "insensitive" } } } }] } : {}) },
      orderBy: { date: "desc" }, take: 200,
      include: { group: { select: { name: true, color: true } }, author: { select: { name: true } }, items: { orderBy: { position: "asc" }, take: 6, select: { label: true, imageUrl: true } }, _count: { select: { items: true } } },
    }),
    db.group.findMany({ where: { active: true, ...(u.role === "ADMIN" ? {} : { intervenantId: u.id }) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.sessionPlan.findMany({ where: { ...mine, sequence: { not: null } }, distinct: ["sequence"], select: { sequence: true }, orderBy: { sequence: "asc" } }),
  ]);
  const byMonth = new Map<string, typeof plans>();
  for (const p of plans) { const k = month(p.date); byMonth.set(k, [...(byMonth.get(k) ?? []), p]); }
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Fiches de séance" subtitle="Vos séances préparées, scannées ou composées, rangées par date et par cycle. Retrouvez une séance passée par posture, thème ou cours."
        actions={<Link href="/gestion/fiches/postures" className="btn-secondary">Bibliothèque de postures</Link>} />

      <Card title="Nouvelle fiche">
        <ActionForm action={createPlan} submit="Créer la fiche" pendingLabel="Envoi et lecture…" className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Date du cours</span><input name="date" type="date" defaultValue={parisParts(new Date()).key} className="input" /></label>
          <label><span className="label">Cours</span><select name="groupId" className="input"><option value="">Hors cours régulier</option>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label><span className="label">Intitulé (facultatif)</span><input name="title" className="input" placeholder="Lu sur la fiche si vide" /></label>
          <label><span className="label">Cycle ou séquence</span><input name="sequence" list="cycles" className="input" placeholder="Hiver, l'ancrage" /><datalist id="cycles">{cycles.map((x) => <option key={x.sequence} value={x.sequence!} />)}</datalist></label>
          <div className="sm:col-span-2">
            <span className="label">Fiche papier (facultatif)</span>
            <ScanPicker />
            {visionReady()
              ? <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="read" defaultChecked /> Lire la fiche automatiquement : date, postures, durées et dessins</label>
              : <p className="mt-2 text-xs text-slate-500">Lecture automatique des fiches manuscrites : ajoutez la clé ANTHROPIC_API_KEY dans les réglages de l&apos;hébergement. Sans elle, la fiche est rangée et vous saisissez le déroulé.</p>}
          </div>
        </ActionForm>
      </Card>

      <form className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1"><span className="label">Rechercher</span><input name="q" defaultValue={q} className="input" placeholder="Posture, thème, mot de la fiche…" /></label>
        <label><span className="label">Cours</span><select name="g" defaultValue={g} className="input"><option value="">Tous</option>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        {cycles.length > 0 && <label><span className="label">Cycle</span><select name="c" defaultValue={c} className="input"><option value="">Tous</option>{cycles.map((x) => <option key={x.sequence} value={x.sequence!}>{x.sequence}</option>)}</select></label>}
        <button className="btn-secondary">Filtrer</button>
      </form>

      {plans.length ? [...byMonth].map(([m, list]) => (
        <section key={m}>
          <h2 className="mb-2 text-sm font-semibold capitalize text-slate-500">{m}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.map((p) => (
              <li key={p.id}>
                <Link href={`/gestion/fiches/${p.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{p.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500">{date(p.date)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {p.group && <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: p.group.color }} />}
                    {[p.group?.name, p.sequence, u.role === "ADMIN" ? p.author.name : null].filter(Boolean).join(", ") || "Hors cours"}
                  </p>
                  {p.items.length > 0 ? (
                    <div className="mt-3 flex items-center gap-2">
                      {p.items.map((it, i) => it.imageUrl
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img key={i} src={it.imageUrl} alt={it.label} title={it.label} className="h-10 w-10 rounded-md bg-slate-50 object-contain" />
                        : <span key={i} title={it.label} className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-50 text-[10px] leading-tight text-slate-500">{it.label.slice(0, 12)}</span>)}
                      {p._count.items > 6 && <span className="text-xs text-slate-500">+{p._count.items - 6}</span>}
                    </div>
                  ) : <p className="mt-3 text-xs text-slate-500">{scanList(p.scans).length ? `${scanList(p.scans).length} page(s) scannée(s), déroulé à compléter` : "Déroulé à composer"}</p>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )) : <Empty>{text || g || c ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant : photographiez une fiche papier ou composez une séance."}</Empty>}
    </div>
  );
}
