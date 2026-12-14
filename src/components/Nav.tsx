"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { ThemeSwitch } from "./ThemeSwitch";

export type NavItem = { href: string; label: string; icon: string; badge?: number };
export type NavGroup = { label: string; items: NavItem[] };

/** Menu du bureau : rail groupé à gauche (ordinateur), volet plein écran (téléphone). */
export function Nav({ groups, user, assoName }: { groups: NavGroup[]; user: { name: string; role: string }; assoName: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    const t = trigger.current;
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); t?.focus(); };
  }, [open]);
  const hit = (h: string) => (h === "/gestion" ? path === h : path === h || path.startsWith(h + "/"));
  // l'entrée la plus précise l'emporte (« Créneaux » plutôt que « Dossiers » sous /gestion/sport-sante/creneaux)
  const best = groups.flatMap((g) => g.items).map((i) => i.href).filter(hit).sort((a, b) => b.length - a.length)[0];
  const on = (h: string) => h === best;
  const role = user.role === "ADMIN" ? "Bureau" : user.role === "INTERVENANT" ? "Intervenant" : "Adhérent";
  const total = groups.flatMap((g) => g.items).reduce((a, i) => a + (i.badge ?? 0), 0);

  const list = (
    <nav aria-label="Menu" className="space-y-5">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="mb-1 px-2.5 text-xs font-medium text-slate-500">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} aria-current={on(i.href) ? "page" : undefined} className="rail-link">
                  <Icon name={i.icon} className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{i.label}</span>
                  {!!i.badge && <span className="ml-auto rounded-md bg-rose-600 px-1.5 text-xs font-semibold leading-5 text-white" aria-label={`${i.badge} à traiter`}>{i.badge}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
  const account = (
    <div className="flex items-center gap-2 border-t border-slate-200 pt-3">
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{user.name}</div><div className="truncate text-xs text-slate-500">{role}</div></div>
      <ThemeSwitch cycle />
      <a href="/espace" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Mon espace adhérent" aria-label="Mon espace adhérent"><Icon name="user" className="h-[18px] w-[18px]" /></a>
      <form action="/deconnexion" method="post"><button className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Se déconnecter" aria-label="Se déconnecter"><Icon name="logout" className="h-[18px] w-[18px]" /></button></form>
    </div>
  );
  const brand = (
    <Link href="/gestion" className="flex items-center gap-2.5 px-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/logo?mark=1" alt="" className="h-8 w-8 rounded-lg ring-1 ring-slate-200" />
      <span className="min-w-0 truncate font-display text-[15px] font-semibold leading-tight">{assoName}</span>
    </Link>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-[color:var(--page-bg)]/95 px-4 py-2.5 backdrop-blur print:hidden md:hidden">
        <div className="min-w-0 flex-1">{brand}</div>
        <button ref={trigger} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="menu-volet" className="relative flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold">
          <Icon name="menu" className="h-4 w-4" />Menu{total > 0 && <span className="absolute -top-1.5 -right-1.5 h-3 w-3 rounded-full bg-rose-600 ring-2 ring-[color:var(--page-bg)]" aria-hidden />}
        </button>
      </header>
      {open && (
        <div id="menu-volet" role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-[color:var(--page-bg)] px-4 pt-3 pb-6 md:hidden">
          <div className="mb-4 flex items-center gap-3"><div className="min-w-0 flex-1">{brand}</div><button ref={closeBtn} type="button" onClick={() => setOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white" aria-label="Fermer le menu"><Icon name="close" className="h-5 w-5" /></button></div>
          <div className="flex-1">{list}</div>
          <div className="mt-6">{account}</div>
        </div>
      )}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-5 border-r border-slate-200 px-3 py-4 print:hidden md:flex">
        {brand}
        <div className="-mx-1 flex-1 overflow-y-auto px-1 pl-3 [scrollbar-width:thin]">{list}</div>
        {account}
      </aside>
    </>
  );
}
