import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { PATHOLOGIES } from "@/lib/sante";

export const metadata = { title: "Sport santé" };

/** Onglet du site de l'association : présentation courte, renvoie vers le site sport santé. */
export default async function SportSanteTab() {
  if ((await db.setting.findUnique({ where: { key: "site:sportSante" } }))?.value !== "1") notFound();
  return (
    <main className="mx-auto max-w-4xl px-4 py-14">
      <h1 className="text-4xl font-semibold tracking-tight">Sport santé</h1>
      <p className="mt-4 max-w-2xl text-lg text-[#4b5550]">Un programme de yoga adapté pour les personnes dont la santé demande une pratique encadrée : bilan d&apos;entrée, petits groupes, suivi régulier et lien avec votre médecin.</p>
      <p className="mt-6 max-w-2xl text-[#4b5550]">Il s&apos;adresse notamment aux personnes concernées par : {Object.values(PATHOLOGIES).map((p) => p.label.toLowerCase()).join(", ")}.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/apa" className="site-btn">Découvrir le programme</Link>
        <Link href="/apa/demande" className="site-btn-ghost">Demander un rendez-vous</Link>
      </div>
    </main>
  );
}
