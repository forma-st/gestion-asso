/** Affiché pendant le chargement d'une page : une silhouette calme plutôt qu'un écran figé. */
export function PageSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="max-w-6xl motion-safe:animate-pulse" aria-busy="true" aria-live="polite">
      <span className="sr-only">Chargement…</span>
      <div className="h-8 w-56 rounded-lg bg-slate-200" />
      <div className="mt-2 h-4 w-80 max-w-full rounded bg-slate-100" />
      <div className="card mt-6 divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="h-4 flex-1 rounded bg-slate-100" />
            <div className="hidden h-4 w-20 rounded bg-slate-100 sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
