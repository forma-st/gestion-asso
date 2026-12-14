import { readLocal } from "@/lib/storage";

/** Fiches de séance : lecture des scans par Claude (ANTHROPIC_API_KEY). Les scans ne contiennent aucune donnée d'adhérent. */
export const visionReady = () => !!process.env.ANTHROPIC_API_KEY;
export const scanList = (s: string) => s.split("\n").filter(Boolean);
export const isPdf = (u: string) => /\.pdf($|\?)/i.test(u);

export type Read = {
  date?: string | null; title?: string | null; sequence?: string | null; theme?: string | null; notes?: string | null; text?: string | null;
  items: { label: string; sanskrit?: string | null; duration?: string | null; notes?: string | null; drawing?: { page: number; x: number; y: number; w: number; h: number } | null }[];
};

const PROMPT = `Tu lis la fiche de préparation d'une séance de yoga d'un professeur (souvent manuscrite, avec des croquis de postures).
Les fichiers joints sont les pages de la fiche, dans l'ordre (page 0, 1, …).
Réponds uniquement avec un objet JSON, sans texte autour :
{"date":"AAAA-MM-JJ ou null","title":"intitulé court de la séance","sequence":"cycle ou séquence si indiqué, sinon null","theme":"thème ou intention, sinon null","notes":"remarques générales, sinon null","text":"transcription fidèle de toute la fiche",
"items":[{"label":"nom de la posture ou de l'exercice en français","sanskrit":"nom sanskrit s'il est écrit ou évident, sinon null","duration":"durée ou nombre de respirations, sinon null","notes":"consignes, variantes, précautions, sinon null","drawing":{"page":0,"x":0.1,"y":0.2,"w":0.2,"h":0.15} ou null}]}
Les items suivent l'ordre de la séance (respirations, échauffement, postures, relaxation). "drawing" encadre le croquis de cet item sur la page indiquée, en fractions de la largeur et de la hauteur de la page (x,y = coin haut gauche), avec une petite marge ; null s'il n'y a pas de croquis. N'invente rien : laisse null ce qui est illisible.`;

async function bytes(url: string) {
  const local = await readLocal(url);
  if (local) return local;
  const r = await fetch(url);
  if (!r.ok) throw new Error("Scan introuvable.");
  return Buffer.from(await r.arrayBuffer());
}
const mime = (u: string) => (isPdf(u) ? "application/pdf" : /\.png($|\?)/i.test(u) ? "image/png" : /\.webp($|\?)/i.test(u) ? "image/webp" : "image/jpeg");

export async function readScans(urls: string[]): Promise<Read> {
  if (!visionReady()) throw new Error("Lecture automatique non configurée : ajoutez ANTHROPIC_API_KEY dans les variables d'environnement.");
  const content: unknown[] = [];
  for (const u of urls.slice(0, 6)) {
    const data = (await bytes(u)).toString("base64");
    content.push(isPdf(u) ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } } : { type: "image", source: { type: "base64", media_type: mime(u), data } });
  }
  content.push({ type: "text", text: PROMPT });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 8000, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!r.ok) throw new Error(r.status === 401 ? "Clé ANTHROPIC_API_KEY refusée." : `Lecture impossible (erreur ${r.status}).`);
  const j = (await r.json()) as { content: { type: string; text?: string }[] };
  const text = j.content.find((c) => c.type === "text")?.text ?? "";
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("La fiche n'a pas pu être lue.");
  const out = JSON.parse(m[0]) as Read;
  out.items = Array.isArray(out.items) ? out.items.filter((i) => i?.label).slice(0, 80) : [];
  return out;
}

/** Comparaison souple des noms de postures (accents, casse, tirets). */
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
