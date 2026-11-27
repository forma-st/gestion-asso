import Link from "next/link";
import { getAsso } from "@/lib/association";

export const metadata = { title: "Merci !" };

export default async function Thanks({ searchParams }: { searchParams: Promise<{ t?: string; paye?: string }> }) {
  const { t, paye } = await searchParams;
  const a = await getAsso();
  return (
    <main className="mx-auto max-w-2xl px-4 py-20 text-center">
      <div className="text-6xl">🙏</div>
      <h1 className="mt-4 text-4xl font-semibold">Merci et bienvenue !</h1>
      {paye === "1" && <p className="mt-4 text-lg">Votre paiement est confirmé : votre adhésion est <b>validée</b>.</p>}
      {paye === "verif" && <p className="mt-4 text-lg">Votre paiement est en cours de vérification ; vous recevrez une confirmation par e-mail.</p>}
      {paye === "0" && <p className="mt-4 text-lg text-[#b42318]">Le paiement n&apos;a pas abouti. Vous pouvez réessayer depuis le lien reçu par e-mail ou régler au premier cours.</p>}
      {!paye && <p className="mt-4 text-lg">Votre demande d&apos;adhésion est enregistrée. Il ne reste qu&apos;à régler au premier cours (chèque, espèces, ANCV) ou en ligne.</p>}
      <p className="mt-2 text-[#6b7570]">Un e-mail récapitulatif vous a été envoyé. Pensez à apporter une tenue confortable !</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">{t && <Link href={`/renouveler/${t}`} className="site-btn">Suivre mon adhésion</Link>}<Link href="/" className="site-btn-ghost">Retour au site</Link></div>
      <p className="mt-10 text-sm text-[#8a928e]">Une question ? {a.email}</p>
    </main>
  );
}
