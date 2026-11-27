"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeSwitch } from "./ThemeSwitch";

export type NavItem = { href: string; label: string; emoji: string; badge?: number };

/** Menu du back-office : colonne à gauche (ordinateur), barre défilante en haut (téléphone). */
export function Nav({ items, user, assoName }: { items: NavItem[]; user: { name: string; role: string }; assoName: string }) {
  const path = usePathname();
  const on = (h: string) => (h === "/gestion" ? path === h : path === h || path.startsWith(h + "/"));
  const link = (i: NavItem, mobile = false) => (
    <Link key={i.href} href={i.href} className={`relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition ${on(i.href) ? "nav-on font-medium text-white" : "text-[rgba(255,255,255,.82)] hover:bg-[rgba(255,255,255,.12)] hover:text-[#fff]"} ${mobile ? "" : "w-full"}`}>
      <span aria-hidden className="text-base leading-none">{i.emoji}</span>{i.label}
      {!!i.badge && <span className="ml-auto rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold text-white">{i.badge}</span>}
    </Link>
  );
  return (
    <>
      <header className="nav-navy sticky top-0 z-30 print:hidden md:hidden">
        <div className="flex items-center justify-between px-4 pt-3 pb-2"><span className="font-semibold text-white">{assoName}</span><ThemeSwitch compact /></div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3">{items.map((i) => link(i, true))}</nav>
      </header>
      <aside className="nav-navy sticky top-3 z-30 m-3 mr-0 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col rounded-[28px] py-4 shadow-[0_20px_50px_-20px_rgba(11,22,48,.7)] print:hidden md:flex">
        <Link href="/gestion" className="mx-3 flex items-center gap-3 rounded-2xl bg-[#fff] p-2 shadow">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/api/logo?mark=1" alt="" className="h-9 w-9 rounded-xl" />
          <span className="min-w-0 truncate text-sm font-semibold text-[#14213d]">{assoName}</span>
        </Link>
        <nav className="mt-4 flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4 [scrollbar-width:none]">{items.map((i) => link(i))}</nav>
        <div className="space-y-2 border-t border-[rgba(255,255,255,.12)] px-4 pt-3">
          <ThemeSwitch full />
          <div className="flex items-center gap-2 text-sm">
            <div className="min-w-0 flex-1"><div className="truncate font-medium text-white">{user.name}</div><div className="truncate text-xs text-[rgba(255,255,255,.6)]">{user.role === "ADMIN" ? "Bureau" : user.role === "INTERVENANT" ? "Intervenant" : "Adhérent"}</div></div>
            <a href="/espace" className="rounded-lg px-2 py-1 text-xs text-[rgba(255,255,255,.7)] hover:bg-[rgba(255,255,255,.1)]" title="Mon espace adhérent">👤</a>
            <form action="/deconnexion" method="post"><button className="rounded-lg px-2 py-1 text-xs text-[rgba(255,255,255,.7)] hover:bg-[rgba(255,255,255,.1)]" title="Se déconnecter">⎋</button></form>
          </div>
        </div>
      </aside>
    </>
  );
}
