import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAsso, getLogo } from "@/lib/association";
import { currentUser } from "@/lib/auth";

/** Mini-site public de l'association : couleurs et contenus réglés dans Gestion › Site internet. */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [a, logo, pages, u] = await Promise.all([getAsso(), getLogo(), db.page.findMany({ where: { published: true }, orderBy: { position: "asc" }, select: { slug: true, title: true } }).then(async (p) => (await db.setting.findUnique({ where: { key: "site:sportSante" } }))?.value === "1" ? [{ slug: "", title: "Sport santé" }, ...p] : p), currentUser()]);
  if (!a.siteEnabled && !u) notFound();
  return (
    <div className="site min-h-screen" style={{ ["--site" as string]: a.siteColor, ["--accent" as string]: a.siteAccent }}>
      <header className="sticky top-0 z-20 border-b border-[rgba(0,0,0,.06)] bg-[rgba(251,250,247,.85)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={logo ? "/api/logo" : "/api/logo?mark"} alt="" className="h-9 w-9 rounded-xl object-contain" /><span className="text-[#1f2a2a]">{a.shortName || a.name}</span></Link>
          <nav className="ml-auto hidden items-center gap-5 text-sm text-[#4b5550] md:flex">
            <Link href="/#cours" className="hover:text-[var(--site)]">Cours</Link>
            {a.showPrices && <Link href="/#tarifs" className="hover:text-[var(--site)]">Tarifs</Link>}
            <Link href="/#agenda" className="hover:text-[var(--site)]">Agenda</Link>
            <Link href="/cadeau" className="hover:text-[var(--site)]">Offrir</Link>
            {pages.map((p) => <Link key={p.slug} href={p.slug ? `/p/${p.slug}` : "/sport-sante"} className="hover:text-[var(--site)]">{p.title}</Link>)}
            <Link href="/#contact" className="hover:text-[var(--site)]">Contact</Link>
          </nav>
          <Link href={u ? (u.role === "ADHERENT" ? "/espace" : "/gestion") : "/connexion"} className="ml-auto whitespace-nowrap text-sm text-[#4b5550] hover:text-[var(--site)] md:ml-0">{u ? "Mon espace" : "Se connecter"}</Link>
          <Link href="/adhesion" className="site-btn px-4 py-2 text-sm">Adhérer</Link>
        </div>
        <nav aria-label="Rubriques" className="flex gap-1 overflow-x-auto px-3 pb-2 text-sm text-[#4b5550] md:hidden [scrollbar-width:none]">
          {[["/#cours", "Cours"], ...(a.showPrices ? [["/#tarifs", "Tarifs"]] : []), ["/#agenda", "Agenda"], ["/cadeau", "Offrir"], ...pages.map((p) => [p.slug ? `/p/${p.slug}` : "/sport-sante", p.title]), ["/#contact", "Contact"]].map(([h, l]) => <Link key={h} href={h} className="shrink-0 rounded-full px-3 py-1.5 hover:bg-[rgba(0,0,0,.05)]">{l}</Link>)}
        </nav>
      </header>
      {children}
      <footer id="contact" className="mt-20 bg-[#1f2a2a] text-[#d7dcd8]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3">
          <div><div className="text-lg font-semibold text-[#fff]">{a.name}</div><p className="mt-2 text-sm opacity-80">{a.tagline}</p></div>
          <div className="text-sm"><div className="mb-2 font-semibold text-[#fff]">Nous contacter</div>{a.email && <a href={`mailto:${a.email}`} className="block hover:underline">{a.email}</a>}{a.phone && <a href={`tel:${a.phone}`} className="block hover:underline">{a.phone}</a>}<p className="mt-1 opacity-80">{[a.address, a.postalCode, a.city].filter(Boolean).join(" ")}</p></div>
          <div className="text-sm"><div className="mb-2 font-semibold text-[#fff]">Suivez-nous</div>{a.instagram && <a href={a.instagram} target="_blank" className="block hover:underline">Instagram</a>}{a.facebook && <a href={a.facebook} target="_blank" className="block hover:underline">Facebook</a>}<Link href="/p/mentions-legales" className="mt-3 block text-xs opacity-60 hover:underline">Mentions légales et données personnelles</Link></div>
        </div>
        <div className="pb-6 text-center text-xs opacity-50">Association loi 1901{a.rna ? `, ${a.rna}` : ""}</div>
      </footer>
    </div>
  );
}
