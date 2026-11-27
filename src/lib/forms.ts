/** Lecture sûre des champs de formulaire. */
export const s = (f: FormData, k: string, max = 500) => { const v = f.get(k); return v == null || String(v).trim() === "" ? null : String(v).trim().slice(0, max); };
export const num = (f: FormData, k: string) => { const v = s(f, k); if (v == null) return null; const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
export const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
export const dayOk = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const hmOk = (v: string | null) => !!v && /^\d{2}:\d{2}$/.test(v);
