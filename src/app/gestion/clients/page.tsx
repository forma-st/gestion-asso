import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { eur } from "@/lib/format";
import { CLIENT_KINDS } from "@/lib/invoices";
import { Badge, PageHeader } from "@/components/ui";
import { ClientForm } from "./ClientForm";

export const metadata = { title: "Clients" };

export default async function Clients() {
  await requireAdmin();
  const list = await db.client.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { invoices: { where: { kind: "FACTURE", status: { in: ["EMISE", "PAYEE"] } }, select: { total: true, status: true } }, _count: { select: { contracts: { where: { active: true } } } } } });
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="🏢 Clients" subtitle="Structures auxquelles l'association facture des prestations : mairie, centre social, école, entreprise…" actions={<Link href="/gestion/factures" className="btn-secondary">🧾 Factures</Link>} />
      <div className="card overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">Client</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Identifiant</th><th className="px-4 py-2 text-right">Facturé</th><th className="px-4 py-2 text-right">À encaisser</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{list.map((c) => <tr key={c.id} className={c.active ? "" : "opacity-50"}><td className="px-4 py-2"><Link href={`/gestion/clients/${c.id}`} className="font-medium text-link-600 hover:underline">{c.name}</Link>{c._count.contracts > 0 && <span className="ml-1 text-xs" title="Facturation mensuelle">🔁 {c._count.contracts}</span>}<div className="text-xs text-slate-500">{c.city}</div></td><td className="px-4 py-2"><Badge className="bg-slate-100 text-slate-600">{CLIENT_KINDS[c.kind]?.split(" (")[0]}</Badge></td><td className="px-4 py-2 text-xs">{c.siret ? `SIRET ${c.siret}` : c.siren ? `SIREN ${c.siren}` : <span className="text-amber-700">à compléter</span>}</td><td className="px-4 py-2 text-right tabular-nums">{eur(c.invoices.reduce((a, i) => a + i.total, 0))}</td><td className="px-4 py-2 text-right tabular-nums">{eur(c.invoices.filter((i) => i.status === "EMISE").reduce((a, i) => a + i.total, 0))}</td></tr>)}
          {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Aucun client.</td></tr>}</tbody></table></div>
      <details className="card" open={!list.length}><summary className="cursor-pointer px-5 py-3 font-semibold text-link-600">+ Nouveau client</summary><div className="border-t border-slate-100 p-5"><ClientForm /></div></details>
    </div>
  );
}
