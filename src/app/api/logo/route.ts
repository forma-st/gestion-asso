import { getAsso, getLogo } from "@/lib/association";

export const dynamic = "force-dynamic";
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

/** Logo de l'association : image déposée, ou monogramme (?mark = version carrée). */
export async function GET(req: Request) {
  const logo = await getLogo();
  if (logo) {
    const [meta, b64] = logo.split(",");
    return new Response(Buffer.from(b64, "base64"), { headers: { "Content-Type": meta.match(/data:(.*?);/)?.[1] ?? "image/png", "Cache-Control": "public, max-age=300" } });
  }
  const a = await getAsso();
  // marque dessinée : un cercle ouvert (souffle) et un point, aux couleurs de l'association
  const mark = (x = 0, y = 0) => `<g transform="translate(${x} ${y})"><path d="M37 13.1A17 17 0 1 0 41 24" fill="none" stroke="${esc(a.siteColor)}" stroke-width="4.2" stroke-linecap="round"/><circle cx="24" cy="24" r="3.6" fill="${esc(a.siteAccent || a.siteColor)}"/></g>`;
  if (new URL(req.url).searchParams.has("mark")) return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${mark()}</svg>`, { headers: { "Content-Type": "image/svg+xml" } });
  const w = Math.max(160, 64 + a.name.length * 11);
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="56" viewBox="0 0 ${w} 56">${mark(0, 4)}<text x="60" y="${a.tagline ? 30 : 36}" font-family="Georgia,serif" font-size="18" font-weight="600" fill="#1c2a24">${esc(a.name)}</text>${a.tagline ? `<text x="60" y="47" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#5f6e65">${esc(a.tagline)}</text>` : ""}</svg>`, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300" } });
}
