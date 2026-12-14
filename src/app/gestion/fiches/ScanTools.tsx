"use client";
import { useRef, useState } from "react";

/** Réduit une photo (2200 px, JPEG) avant l'envoi : plus rapide, et sous la limite d'envoi. */
async function shrink(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || f.size < 900_000) return f;
  const img = await createImageBitmap(f).catch(() => null);
  if (!img) return f;
  const k = Math.min(1, 2200 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  return b ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
}

/** Photographier la fiche avec l'appareil du téléphone ou de la tablette, ou choisir des fichiers (photos, PDF). */
export function ScanPicker() {
  const field = useRef<HTMLInputElement>(null);
  const [list, setList] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const add = async (fl: FileList | null) => {
    if (!fl?.length) return;
    setBusy(true);
    const next = [...list, ...(await Promise.all([...fl].map(shrink)))].slice(0, 6);
    const dt = new DataTransfer();
    next.forEach((f) => dt.items.add(f));
    field.current!.files = dt.files;
    setList(next); setBusy(false);
  };
  const pick = "btn-secondary min-h-11 cursor-pointer";
  return (
    <div>
      <input ref={field} type="file" name="scans" multiple hidden />
      <div className="flex flex-wrap gap-2">
        <label className={pick}>Photographier une page<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>
        <label className={pick}>Choisir des fichiers<input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>
      </div>
      {busy && <p className="mt-2 text-sm text-slate-500">Préparation des photos…</p>}
      {list.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
          {list.map((f, i) => <li key={i} className="rounded-md bg-slate-100 px-2 py-1">Page {i + 1}, {f.type === "application/pdf" ? "PDF" : "photo"}, {Math.round(f.size / 1024)} Ko</li>)}
        </ul>
      )}
    </div>
  );
}

type Box = { x: number; y: number; w: number; h: number };
const parse = (c?: string | null) => { const m = c?.match(/^(\d+):([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/); return m ? { page: +m[1], box: { x: +m[2], y: +m[3], w: +m[4], h: +m[5] } } : null; };

/** Découper le croquis d'une posture dans la photo de la fiche (zone proposée par la lecture automatique quand elle existe). */
export function Cropper({ scans, crop }: { scans: string[]; crop?: string | null }) {
  const init = parse(crop);
  const [page, setPage] = useState(Math.min(init?.page ?? 0, scans.length - 1));
  const [box, setBox] = useState<Box | null>(init?.box ?? null);
  const [clean, setClean] = useState(true);
  const [out, setOut] = useState("");
  const img = useRef<HTMLImageElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const at = (e: React.PointerEvent) => { const r = img.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const cut = (b: Box | null = box, cl = clean) => {
    const im = img.current;
    if (!b || !im?.naturalWidth || b.w < 0.01 || b.h < 0.01) return;
    const sx = b.x * im.naturalWidth, sy = b.y * im.naturalHeight, sw = b.w * im.naturalWidth, sh = b.h * im.naturalHeight;
    const k = Math.min(1, 700 / Math.max(sw, sh));
    const c = document.createElement("canvas");
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height);
    if (cl) { // fond du papier rendu transparent, trait foncé conservé
      const d = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const l = 0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2];
        if (l > 170) d.data[i + 3] = 0; else { d.data[i] = d.data[i + 1] = d.data[i + 2] = 30; d.data[i + 3] = Math.min(255, (170 - l) * 3); }
      }
      ctx.putImageData(d, 0, 0);
    }
    setOut(c.toDataURL("image/png"));
  };
  if (!scans.length) return <p className="text-sm text-slate-500">Ajoutez une photo de la fiche pour y découper le dessin.</p>;
  return (
    <div className="space-y-2">
      <input type="hidden" name="image" value={out} />
      {scans.length > 1 && (
        <div className="flex flex-wrap gap-1">{scans.map((_, i) => <button key={i} type="button" onClick={() => { setPage(i); setBox(null); setOut(""); }} className={`min-h-9 rounded-md px-3 text-xs font-semibold ${i === page ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>Page {i + 1}</button>)}</div>
      )}
      <p className="text-xs text-slate-500">Tracez un cadre autour du dessin, au doigt ou à la souris.</p>
      <div className="relative inline-block max-w-full touch-none select-none"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e); setBox({ ...start.current, w: 0, h: 0 }); }}
        onPointerMove={(e) => { if (!start.current) return; const p = at(e), s0 = start.current; setBox({ x: Math.min(s0.x, p.x), y: Math.min(s0.y, p.y), w: Math.abs(p.x - s0.x), h: Math.abs(p.y - s0.y) }); }}
        onPointerUp={() => { start.current = null; cut(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={scans[page]} crossOrigin="anonymous" alt={`Page ${page + 1} de la fiche`} className="block max-h-[70vh] max-w-full rounded-md border border-slate-200" onLoad={() => cut()} draggable={false} />
        {box && <span className="pointer-events-none absolute border-2 border-brand-600 bg-brand-600/10" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clean} onChange={(e) => { setClean(e.target.checked); cut(box, e.target.checked); }} /> Effacer le fond du papier</label>
      {out && (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={out} alt="Aperçu du dessin découpé" className="h-24 rounded-md border border-slate-200 bg-white object-contain p-1" />
          <span className="text-xs text-slate-500">Aperçu du dessin</span>
        </div>
      )}
    </div>
  );
}
