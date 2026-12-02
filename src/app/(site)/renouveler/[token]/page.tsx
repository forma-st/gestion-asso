import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { date, eur, MEMBERSHIP_STATUSES, PAYMENT_METHODS, WEEKDAYS } from "@/lib/format";
import { parseLines } from "@/lib/memberships";
import { isHelloAssoConfigured } from "@/lib/helloasso";
import { confirmRenewal } from "./actions";

export const metadata = { title: "Mon adhésion", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Renewal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string; paiement?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const m = await db.membership.findFirst({ where: { token }, include: { member: { include: { enrollments: { include: { group: true } } } }, season: true, payments: { orderBy: { createdAt: "asc" } } } });
  if (!m) notFound();
  const a = await getAsso();
  const ha = await isHelloAssoConfigured();
  const paid = m.payments.filter((p) => p.paidAt).reduce((x, p) => x + p.amount, 0);
  const due = Math.max(0, m.total - m.discount - paid);
  const groups = m.member.enrollments.filter((e) => e.group.seasonId === m.seasonId && e.status !== "ARRETE");
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <p className="text-sm uppercase tracking-widest text-[#6b7570]">Saison {m.season.label}</p>
      <h1 className="mt-1 text-3xl font-semibold">Bonjour {m.member.firstName} !</h1>
      {sp.ok === "1" && <p className="mt-4 rounded-2xl bg-[#e7f4ee] px-4 py-3 text-[#1e6b4b]">✓ C&apos;est noté, merci ! {due > 0 ? "Pensez à apporter votre règlement au prochain cours." : ""}</p>}
      {sp.ok === "non" && <p className="mt-4 rounded-2xl bg-[#f6f4ef] px-4 py-3">C&apos;est noté. Merci pour cette saison passée avec nous, et à bientôt peut-être !</p>}
      {sp.paiement === "erreur" && <p className="mt-4 rounded-2xl bg-[#fdecea] px-4 py-3 text-[#b42318]">Le paiement en ligne n&apos;a pas pu démarrer. Réessayez ou réglez au prochain cours.</p>}
      <div className="site-card mt-6 space-y-3 p-6">
        <div className="flex items-center justify-between"><b>Votre adhésion</b><span className={`badge ${MEMBERSHIP_STATUSES[m.status].color}`}>{MEMBERSHIP_STATUSES[m.status].label}</span></div>
        <ul className="text-sm">{parseLines(m.lines).map((l, i) => <li key={i} className="flex justify-between py-0.5"><span>{l.label}</span><span>{eur(l.price)}</span></li>)}{m.discount > 0 && <li className="flex justify-between py-0.5"><span>Remise</span><span>{eur(-m.discount)}</span></li>}</ul>
        <div className="flex justify-between border-t border-[#ece8e1] pt-2 font-semibold"><span>Reste à régler</span><span style={{ color: "var(--site)" }}>{eur(due)}</span></div>
        {groups.length > 0 && <p className="text-sm text-[#6b7570]">Cours : {groups.map((e) => `${e.group.name} (${WEEKDAYS[e.group.weekday]} ${e.group.startTime})${e.status === "ATTENTE" ? " — liste d'attente" : ""}`).join(", ")}</p>}
        {m.payments.length > 0 && <ul className="text-xs text-[#6b7570]">{m.payments.map((p) => <li key={p.id}>· {PAYMENT_METHODS[p.method]} {eur(p.amount)} — {p.paidAt ? `reçu le ${date(p.paidAt)}` : p.dueDate ? `prévu le ${date(p.dueDate)}` : "en attente"}</li>)}</ul>}
      </div>
      {m.status !== "ANNULEE" && (m.status === "PREINSCRIPTION" || due > 0) && (
        <form action={confirmRenewal.bind(null, token)} className="site-card mt-6 space-y-4 p-6">
          <b>{m.status === "PREINSCRIPTION" ? "Je confirme ma réinscription" : "Régler mon adhésion"}</b>
          {m.status === "PREINSCRIPTION" && a.healthRule !== "AUCUN" && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="health" className="mt-1" /> J&apos;atteste avoir rempli le questionnaire de santé et répondu NON à toutes les questions.</label>}
          {due > 0 && <div className="space-y-2">
            {ha && <label className="flex items-center gap-3 rounded-2xl border-2 border-[#ece8e1] p-3"><input type="radio" name="pay" value="HELLOASSO" defaultChecked /> 💳 Payer {eur(due)} en ligne (HelloAsso)</label>}
            <label className="flex items-center gap-3 rounded-2xl border-2 border-[#ece8e1] p-3"><input type="radio" name="pay" value="SUR_PLACE" defaultChecked={!ha} /> 🤝 Au prochain cours :<select name="payMethod" className="input max-w-[15rem] py-1"><option>chèque</option><option>3 chèques</option><option>espèces</option><option>virement</option><option>ANCV / Pass&apos;Sport</option></select></label>
          </div>}
          <div className="flex flex-wrap gap-3"><button className="site-btn">{m.status === "PREINSCRIPTION" ? "Je me réinscris" : "Valider"}</button>{m.status === "PREINSCRIPTION" && <button name="decline" value="on" className="site-btn-ghost">Je ne continue pas cette saison</button>}</div>
          {a.iban && <p className="text-xs text-[#6b7570]">Virement : IBAN {a.iban}{a.bic ? ` · BIC ${a.bic}` : ""} — référence « {m.member.lastName} {m.season.label} ».</p>}
        </form>
      )}
      <p className="mt-6 text-center text-sm text-[#6b7570]">Pour répondre « je viens / je ne viens pas » aux cours et discuter avec le groupe, activez votre espace adhérent (lien envoyé par e-mail par le bureau).</p>
    </main>
  );
}
