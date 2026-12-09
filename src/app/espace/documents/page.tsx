import { db } from "@/lib/db";
import { Icon } from "@/components/Icon";
import { requireMember } from "@/lib/auth";
import { date, eur, PAYMENT_METHODS } from "@/lib/format";

export const metadata = { title: "Documents" };

export default async function MyDocs() {
  const u = await requireMember();
  const vis = u.role === "ADHERENT" ? ["ADHERENTS", "PUBLIC"] : ["INTERVENANTS", "ADHERENTS", "PUBLIC"];
  const [docs, memberships] = await Promise.all([
    db.document.findMany({ where: { visibility: { in: vis } }, orderBy: [{ category: "asc" }, { date: "desc" }] }),
    u.memberId ? db.membership.findMany({ where: { memberId: u.memberId, status: { not: "ANNULEE" } }, orderBy: { createdAt: "desc" }, include: { season: true, payments: { where: { paidAt: { not: null } } } } }) : [],
  ]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Documents</h1>
      {memberships.length > 0 && (
        <section className="card divide-y divide-slate-100">
          <h2 className="px-4 py-3 font-semibold">Mes attestations</h2>
          {memberships.map((m) => <div key={m.id} className="px-4 py-3 text-sm"><a href={`/api/attestation/adhesion/${m.id}`} target="_blank" className="font-medium text-link-600">Attestation d&apos;adhésion {m.season.label}</a>
            <ul className="mt-1">{m.payments.map((p) => <li key={p.id}><a href={`/api/attestation/${p.id}`} target="_blank" className="flex min-h-11 items-center gap-2 text-sm font-medium text-link-600 hover:underline"><Icon name="download" className="h-4 w-4 shrink-0" /><span className="flex flex-col py-1"><span>Attestation de paiement</span><span className="text-xs font-normal text-slate-500">{eur(p.amount)}, {PAYMENT_METHODS[p.method].toLowerCase()}, {date(p.paidAt)}</span></span></a></li>)}</ul></div>)}
        </section>
      )}
      <section className="card divide-y divide-slate-100">
        <h2 className="px-4 py-3 font-semibold">Documents de l&apos;association</h2>
        {docs.map((d) => <a key={d.id} href={d.fileUrl ?? "#"} target="_blank" className="flex items-center gap-3 px-4 py-3 text-sm"><Icon name="file" className="h-5 w-5 shrink-0 text-slate-500" /><span className="flex-1">{d.title}</span><span className="text-xs text-slate-400">{date(d.date)}</span></a>)}
        {!docs.length && <p className="px-4 py-3 text-sm text-slate-500">Règlement intérieur, comptes rendus d&apos;AG… apparaîtront ici.</p>}
      </section>
    </div>
  );
}
