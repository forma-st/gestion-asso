import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin, requireStaff } from "@/lib/auth";
import { date, eur } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { assignEquipment, deleteEquipment, returnEquipment, saveEquipment, setEquipmentStatus } from "./actions";

export const metadata = { title: "Matériel" };

const CATS: Record<string, string> = { TAPIS: "Tapis", ACCESSOIRE: "Accessoires (briques, sangles, coussins…)", SONO: "Son et musique", MOBILIER: "Mobilier, rangement", INFORMATIQUE: "Informatique", AUTRE: "Autre" };
const STATUS: Record<string, { label: string; color: string }> = {
  DISPONIBLE: { label: "Rangé", color: "bg-slate-100 text-slate-700" },
  CONFIE: { label: "Confié", color: "bg-sky-100 text-sky-800" },
  REPARATION: { label: "En réparation", color: "bg-amber-100 text-amber-800" },
  REFORME: { label: "Réformé", color: "bg-rose-50 text-rose-700" },
};
const TABS = [["", "Tout"], ["CONFIE", "Confié"], ["DISPONIBLE", "Rangé"], ["REPARATION", "En réparation"], ["REFORME", "Réformé"]] as const;
const iso = (d?: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d) : "");

export default async function Materiel({ searchParams }: { searchParams: Promise<{ f?: string; mine?: string }> }) {
  const me = await requireStaff();
  const admin = isAdmin(me);
  const sp = await searchParams;
  const mine = !admin || !!sp.mine;
  const [items, staff, facilities] = await Promise.all([
    db.equipment.findMany({ where: { ...(mine ? { holderId: me.id } : {}), ...(sp.f ? { status: sp.f } : { status: { not: "REFORME" } }) }, orderBy: [{ category: "asc" }, { name: "asc" }], include: { holder: { select: { name: true } }, facility: { select: { name: true } }, moves: { orderBy: { at: "desc" }, take: 8 } } }),
    admin ? db.user.findMany({ where: { role: { in: ["ADMIN", "INTERVENANT"] }, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    db.facility.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const now = new Date();
  const value = items.filter((x) => x.status !== "REFORME").reduce((a, x) => a + (x.unitPrice ?? 0) * x.quantity, 0);
  const late = items.filter((x) => x.dueBack && x.dueBack < now && x.status === "CONFIE");
  // qui a quoi : la question que pose le bureau
  const byHolder = new Map<string, { name: string; lines: string[] }>();
  for (const x of items.filter((i) => i.status === "CONFIE")) { const k = x.holderId ?? `ext:${x.holderName}`; const h = byHolder.get(k) ?? { name: x.holder?.name ?? `${x.holderName} (extérieur)`, lines: [] }; h.lines.push(`${x.quantity} × ${x.name}`); byHolder.set(k, h); }
  const tab = (f: string) => `/gestion/materiel?${new URLSearchParams({ ...(f ? { f } : {}), ...(sp.mine && admin ? { mine: "1" } : {}) })}`;
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title={mine ? "Mon matériel" : "Matériel"} subtitle={mine ? "Le matériel de l'association qui vous est confié. Rendez-le ici quand vous le rapportez." : "Ce que l'association possède, où c'est rangé et à qui c'est confié."}
        actions={admin && <Link href={sp.mine ? "/gestion/materiel" : "/gestion/materiel?mine=1"} className="btn-secondary">{sp.mine ? "Tout le matériel" : "Ce qui m'est confié"}</Link>} />

      {!mine && (
        <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <li className="border-l-2 border-slate-300 pl-3"><span className="block font-display text-2xl font-semibold tabular-nums">{items.reduce((a, x) => a + x.quantity, 0)}</span><span className="text-sm text-slate-600">objets en service</span></li>
          <li className="border-l-2 border-slate-300 pl-3"><span className="block font-display text-2xl font-semibold tabular-nums">{eur(value)}</span><span className="text-sm text-slate-600">valeur d&apos;achat</span></li>
          <li className="border-l-2 border-slate-300 pl-3"><span className="block font-display text-2xl font-semibold tabular-nums">{byHolder.size}</span><span className="text-sm text-slate-600">personne(s) avec du matériel</span></li>
          <li className={`border-l-2 pl-3 ${late.length ? "border-rose-600" : "border-slate-300"}`}><span className="block font-display text-2xl font-semibold tabular-nums">{late.length}</span><span className="text-sm text-slate-600">retour(s) en retard</span></li>
        </ul>
      )}

      {!mine && byHolder.size > 0 && (
        <section className="card">
          <h2 className="border-b border-slate-200 px-5 py-3 text-lg">Qui a quoi</h2>
          <ul className="divide-y divide-slate-100">{[...byHolder.values()].map((h) => <li key={h.name} className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-[15px]"><b className="w-48 shrink-0">{h.name}</b><span className="text-slate-700">{h.lines.join(", ")}</span></li>)}</ul>
        </section>
      )}

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtrer">{TABS.map(([k, l]) => <Link key={k} href={tab(k)} aria-current={(sp.f ?? "") === k ? "page" : undefined} className={`rounded-full px-3 py-1.5 ${(sp.f ?? "") === k ? "bg-brand-600 font-semibold text-[#fff]" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{l}</Link>)}</nav>

      <section className="card overflow-hidden">
        <ul className="divide-y divide-slate-100">
          {items.map((x) => { const isLate = x.dueBack && x.dueBack < now && x.status === "CONFIE"; return (
            <li key={x.id}>
              <details className="group">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-slate-50">
                  <span className="w-12 shrink-0 font-display text-xl font-semibold tabular-nums">{x.quantity}</span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{x.name}</span><span className="block text-sm text-slate-500">{CATS[x.category] ?? x.category}{x.purchasedAt ? `, acheté le ${date(x.purchasedAt)}` : ""}{x.unitPrice ? `, ${eur(x.unitPrice)} pièce` : ""}</span></span>
                  <span className="w-56 text-sm text-slate-700">{x.status === "CONFIE" ? <>chez <b>{x.holder?.name ?? x.holderName}</b>{x.dueBack && <span className={`block text-xs ${isLate ? "font-semibold text-rose-700" : "text-slate-500"}`}>retour {isLate ? "attendu depuis" : "prévu"} le {date(x.dueBack)}</span>}</> : x.facility ? <>rangé : {x.facility.name}</> : <span className="text-slate-400">lieu non précisé</span>}</span>
                  <Badge className={STATUS[x.status]?.color ?? ""}>{STATUS[x.status]?.label ?? x.status}</Badge>
                </summary>
                <div className="grid gap-5 bg-slate-50 px-5 py-4 lg:grid-cols-2">
                  <div className="space-y-4">
                    {admin && x.status !== "REFORME" && (
                      <div><h3 className="mb-2 font-sans text-sm font-semibold">Confier</h3>
                        <ActionForm action={assignEquipment.bind(null, x.id)} submit="Confier" small className="grid gap-2 sm:grid-cols-2">
                          <select name="holderId" className="input" defaultValue=""><option value="">Intervenant ou bureau…</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                          <input name="holderName" placeholder="ou personne / structure extérieure" className="input" />
                          <label><span className="label">Quantité</span><input name="quantity" type="number" min={1} max={x.quantity} defaultValue={x.quantity} className="input" /></label>
                          <label><span className="label">Retour prévu (prêt)</span><input name="dueBack" type="date" className="input" /></label>
                        </ActionForm>
                      </div>
                    )}
                    {x.status === "CONFIE" && (admin || x.holderId === me.id) && (
                      <div><h3 className="mb-2 font-sans text-sm font-semibold">Retour</h3>
                        <ActionForm action={returnEquipment.bind(null, x.id)} submit="Enregistrer le retour" small className="flex flex-wrap items-end gap-2">
                          <select name="facilityId" defaultValue={x.facilityId ?? ""} className="input max-w-xs"><option value="">Rangé où ?</option>{facilities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                        </ActionForm>
                      </div>
                    )}
                    {admin && (
                      <div className="flex flex-wrap gap-2 text-sm">
                        {x.status !== "REPARATION" && x.status !== "REFORME" && <form action={setEquipmentStatus.bind(null, x.id, "REPARATION")}><button className="btn-secondary">En réparation</button></form>}
                        {x.status !== "DISPONIBLE" && x.status !== "CONFIE" && <form action={setEquipmentStatus.bind(null, x.id, "DISPONIBLE")}><button className="btn-secondary">Remettre en service</button></form>}
                        {x.status !== "REFORME" && <form action={setEquipmentStatus.bind(null, x.id, "REFORME")}><button className="btn-secondary" data-confirm={`Réformer ${x.quantity} × ${x.name} (usé, perdu, donné) ? Il sort de l'inventaire mais reste dans l'historique.`}>Réformer</button></form>}
                        <form action={deleteEquipment.bind(null, x.id)}><button className="px-2 py-2 text-slate-500 hover:text-rose-700" data-confirm={`Supprimer définitivement ${x.name} et son historique ? (Pour du matériel usé, préférez « Réformer ».)`}>Supprimer</button></form>
                      </div>
                    )}
                    {admin && (
                      <details><summary className="cursor-pointer text-sm text-link-600">Modifier la fiche</summary>
                        <ActionForm action={saveEquipment.bind(null, x.id)} submit="Enregistrer" small className="mt-2"><Fields x={x} facilities={facilities} /></ActionForm>
                      </details>
                    )}
                  </div>
                  <div><h3 className="mb-2 font-sans text-sm font-semibold">Historique</h3>
                    <ol className="space-y-1.5 text-sm">{x.moves.map((m) => <li key={m.id} className="flex gap-3"><span className="w-24 shrink-0 text-slate-500 tabular-nums">{date(m.at)}</span><span>{MOVE[m.action] ?? m.action}{m.quantity ? ` (${m.quantity})` : ""}{m.detail ? ` ${m.detail}` : ""}{m.byName ? <span className="text-slate-500">, par {m.byName}</span> : null}</span></li>)}</ol>
                    {x.notes && <p className="mt-3 text-sm text-slate-600">{x.notes}</p>}
                  </div>
                </div>
              </details>
            </li>); })}
          {!items.length && <li className="px-5 py-8 text-center text-sm text-slate-500">{mine ? "Aucun matériel ne vous est confié." : "Aucun matériel ici. Ajoutez les tapis, briques ou la sono achetés par l'association."}</li>}
        </ul>
      </section>

      {admin && !sp.mine && (
        <details className="card" open={!items.length}>
          <summary className="cursor-pointer px-5 py-3 font-semibold">+ Ajouter du matériel</summary>
          <div className="border-t border-slate-100 p-5">
            <ActionForm action={saveEquipment.bind(null, null)} submit="Ajouter" reset>
              <Fields facilities={facilities} />
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="expense" /> Passer l&apos;achat en dépense (compte 606, petit matériel)</label><select name="method" aria-label="Moyen de paiement" className="input max-w-[11rem]"><option value="VIREMENT">payé par virement</option><option value="CB">par carte</option><option value="CHEQUE">par chèque</option><option value="ESPECES">en espèces</option></select></div>
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}

const MOVE: Record<string, string> = { ACHAT: "Acheté", CONFIE: "Confié", RETOUR: "Rendu", RANGE: "Remis en service", REPARATION: "Parti en réparation", REFORME: "Réformé", SCINDE: "Lot partagé :", MODIFIE: "Fiche modifiée" };

function Fields({ x, facilities }: { x?: { name: string; category: string; quantity: number; unitPrice: number | null; purchasedAt: Date | null; supplier: string | null; facilityId: string | null; notes: string | null }; facilities: { id: string; name: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="sm:col-span-2"><span className="label">Matériel *</span><input name="name" required defaultValue={x?.name} placeholder="Tapis 183 × 61 cm" className="input" /></label>
      <label><span className="label">Catégorie</span><select name="category" defaultValue={x?.category ?? "TAPIS"} className="input">{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><span className="label">Quantité</span><input name="quantity" type="number" min={1} defaultValue={x?.quantity ?? 1} className="input" /></label>
      <label><span className="label">Prix unitaire (€)</span><input name="unitPrice" inputMode="decimal" defaultValue={x?.unitPrice ?? ""} className="input" /></label>
      <label><span className="label">Acheté le</span><input name="purchasedAt" type="date" defaultValue={iso(x?.purchasedAt)} className="input" /></label>
      <label><span className="label">Fournisseur</span><input name="supplier" defaultValue={x?.supplier ?? ""} className="input" /></label>
      <label><span className="label">Rangé à</span><select name="facilityId" defaultValue={x?.facilityId ?? ""} className="input"><option value="">—</option>{facilities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <label className="sm:col-span-4"><span className="label">Notes</span><input name="notes" defaultValue={x?.notes ?? ""} placeholder="Garantie, numéro de série, état…" className="input" /></label>
    </div>
  );
}
