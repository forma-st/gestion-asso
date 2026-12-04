import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { eur } from "@/lib/format";

export const metadata = { title: "Merci !", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Thanks({ searchParams }: { searchParams: Promise<{ b?: string; paiement?: string }> }) {
  const { b, paiement } = await searchParams;
  const g = b ? await db.giftCard.findUnique({ where: { token: b } }) : null;
  if (!g) notFound();
  const a = await getAsso();
  const paid = g.status !== "EN_ATTENTE";
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <div aria-hidden className="text-6xl">🎁</div>
      <h1 className="mt-4 text-3xl font-semibold">Merci {g.buyerName.split(" ")[0]} !</h1>
      {paid ? <p className="mt-4 text-lg">Le bon « {g.title} » pour {g.recipientName} est réglé et {g.sendTo === "BENEFICIAIRE" ? `vient de partir chez ${g.recipientName}` : "vient de vous être envoyé par e-mail"}.</p>
        : paiement === "ok" || paiement === "verif" ? <p className="mt-4 text-lg">Paiement en cours de vérification : le bon arrive par e-mail dans un instant.</p>
        : <div className="mt-4 space-y-3"><p className="text-lg">Votre commande est enregistrée. Le bon part dès réception de votre règlement de <b>{eur(g.amount)}</b> (chèque à l&apos;ordre de {a.name}, espèces au prochain cours{a.iban ? " ou virement" : ""}).</p>
            {a.iban && <p className="site-card p-4 text-sm">Virement : IBAN <b className="font-mono">{a.iban}</b><br />Référence : <b className="font-mono">{g.code}</b></p>}
            {(paiement === "annule" || paiement === "erreur") && <p className="text-sm text-[#b42318]">Le paiement en ligne n&apos;a pas abouti : vous pouvez régler autrement.</p>}</div>}
      <div className="mt-8 flex flex-wrap justify-center gap-3">{paid && <Link href={`/bon/${g.token}`} className="site-btn">Voir et imprimer le bon</Link>}<Link href="/" className="site-btn-ghost">Retour au site</Link></div>
    </main>
  );
}
