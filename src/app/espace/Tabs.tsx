"use client";
import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";

const TABS = [["/espace", "home", "Accueil"], ["/espace/agenda", "calendar", "Agenda"], ["/espace/messages", "chat", "Messages"], ["/espace/documents", "folder", "Documents"], ["/espace/profil", "user", "Profil"]] as const;

export function EspaceTabs({ unread }: { unread: number }) {
  const path = usePathname();
  // l'espace adhérent reste consultable sans réseau (service worker)
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-[color:var(--page-bg)] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-2xl">
        {TABS.map(([href, icon, label]) => { const on = href === "/espace" ? path === href : path.startsWith(href); return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[13px] ${on ? "font-semibold text-brand-600" : "text-slate-500"}`}>
            <Icon name={icon} className="h-[22px] w-[22px]" />{label}
            {href === "/espace/messages" && unread > 0 && <span className="absolute top-1 right-[30%] rounded-full bg-rose-600 px-1.5 text-xs text-[#fff]" aria-label={`${unread} non lus`}>{unread}</span>}
          </Link>); })}
      </div>
    </nav>
  );
}
