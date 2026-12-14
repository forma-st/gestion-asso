import Link from "next/link";
import { getAsso } from "@/lib/association";

export const metadata = { title: { default: "Sport santé", template: "%s, Sport santé" } };

/**
 * Site sport santé, autonome (peut recevoir son propre nom de domaine pointant vers /apa).
 * Lisibilité d'abord : public souvent âgé ou fatigué, texte en 18 px, contrastes forts, toujours en clair.
 */
export default async function ApaLayout({ children }: { children: React.ReactNode }) {
  const a = await getAsso();
  return (
    <div className="apa min-h-screen bg-[#f3f6f5] text-[17px] leading-relaxed text-[#17302b] sm:text-[18px]" style={{ colorScheme: "light" }}>
      <header className="border-b border-[#d6e1dd] bg-[#f3f6f5]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <Link href="/apa" className="leading-tight">
            <span className="block font-[family-name:var(--font-display)] text-xl font-semibold">Sport santé</span>
            <span className="block text-sm text-[#4d625c]">{a.name}</span>
          </Link>
          <nav className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]">
            <Link href="/apa#parcours" className="hover:underline">Le parcours</Link>
            <Link href="/apa#medecins" className="hover:underline">Médecins</Link>
            <Link href="/apa/mon-suivi" className="hover:underline">Mon suivi</Link>
            <Link href="/apa/demande" className="rounded-full bg-[#1d5e50] px-4 py-2 font-semibold text-[#fff] hover:bg-[#174c41]">Prendre rendez-vous</Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="mt-24 border-t border-[#d6e1dd]">
        <div className="mx-auto grid max-w-5xl gap-6 px-5 py-10 text-[15px] text-[#4d625c] sm:grid-cols-2">
          <p><b className="text-[#17302b]">{a.name}</b>, association loi 1901{a.city ? `, ${a.city}` : ""}. Les données de votre suivi sont chiffrées et réservées à vos encadrants.</p>
          <p className="sm:text-right">{a.phone && <a href={`tel:${a.phone.replace(/\s/g, "")}`} className="block hover:underline">{a.phone}</a>}{a.email && <a href={`mailto:${a.email}`} className="block hover:underline">{a.email}</a>}<Link href="/" className="mt-2 inline-block hover:underline">Site de l&apos;association</Link></p>
        </div>
      </footer>
    </div>
  );
}
