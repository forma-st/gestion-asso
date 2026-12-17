"use client";
/**
 * Déconnexion qui efface aussi les copies gardées pour le hors-ligne (liste de pointage, espace adhérent) :
 * sur un appareil partagé, la personne suivante ne doit rien retrouver. Prévient s'il reste des pointages non envoyés.
 */
export function LogoutForm({ children, className }: { children: React.ReactNode; className?: string }) {
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    let pending = 0;
    try { pending = (JSON.parse(localStorage.getItem("pointage:outbox") || "[]") as unknown[]).length; } catch {}
    if (pending && !window.confirm(`${pending} pointage(s) pas encore envoyé(s), faute de réseau. En vous déconnectant, ils seront perdus. Se déconnecter quand même ?`)) return;
    try { ["pointage:data", "pointage:outbox", "pointage:extra"].forEach((k) => localStorage.removeItem(k)); } catch {}
    try { if ("caches" in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k))); } catch {}
    form.submit();
  }
  return <form action="/deconnexion" method="post" onSubmit={onSubmit} className={className}>{children}</form>;
}
