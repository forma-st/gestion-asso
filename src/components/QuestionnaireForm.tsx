import type { Questionnaire } from "@/lib/questionnaires";

/** Questionnaire à remplir : grandes zones tactiles, utilisable sur tablette, au bilan ou à la maison. */
export function QuestionnaireFields({ q, values }: { q: Questionnaire; values?: Record<string, number | null> }) {
  let n = 0;
  return (
    <div className="space-y-8">
      {q.intro && <p className="whitespace-pre-line text-[15px] text-slate-600">{q.intro}</p>}
      {q.sections.map((sec, si) => (
        <fieldset key={si}>
          {sec.title && <legend className="mb-1 text-lg font-semibold">{sec.title}</legend>}
          {sec.help && <p className="mb-2 text-sm text-slate-600">{sec.help}</p>}
          <ol className="divide-y divide-slate-100">
            {sec.items.map((it) => { n++; const v = values?.[it.id]; return (
              <li key={it.id} className="py-4">
                <p className="mb-2 font-medium">{q.numbered !== false && <span className="tabular-nums text-slate-500">{n}. </span>}{it.text}</p>
                {it.kind === "number" ? (
                  <label className="flex max-w-xs items-center gap-2">
                    <input name={it.id} type="number" inputMode="decimal" min={it.min} max={it.max} step="any" defaultValue={v ?? ""} required={!it.optional} className="input" aria-label={it.text} />
                    {it.unit && <span className="text-sm text-slate-600">{it.unit}</span>}
                  </label>
                ) : (
                  <div className={it.options.length > 5 ? "grid gap-2 sm:grid-cols-2" : "flex flex-wrap gap-2"}>
                    {it.options.map((o, oi) => (
                      <label key={oi} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[15px] has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
                        <input type="radio" name={it.id} value={oi} defaultChecked={v != null && it.options[oi].v === v} required={!it.optional} className="h-5 w-5 shrink-0" />
                        {o.label}
                      </label>
                    ))}
                  </div>
                )}
              </li>); })}
          </ol>
        </fieldset>
      ))}
    </div>
  );
}
