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
  const initials = esc(a.name.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w) && w.length > 2).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "A");
  if (new URL(req.url).searchParams.has("mark")) return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><rect width="48" height="48" rx="14" fill="${esc(a.siteColor)}"/><text x="24" y="31" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="19" font-weight="700" fill="#fff">${initials}</text></svg>`, { headers: { "Content-Type": "image/svg+xml" } });
  const w = Math.max(160, 64 + a.name.length * 11);
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="56" viewBox="0 0 ${w} 56"><rect x="0" y="4" width="48" height="48" rx="14" fill="${esc(a.siteColor)}"/><text x="24" y="36" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="19" font-weight="700" fill="#fff">${initials}</text><text x="60" y="${a.tagline ? 30 : 36}" font-family="Helvetica,Arial,sans-serif" font-size="18" font-weight="700" fill="#14213d">${esc(a.name)}</text>${a.tagline ? `<text x="60" y="47" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#71717a">${esc(a.tagline)}</text>` : ""}</svg>`, { headers: { "Content-Type": "image/svg+xml" } });
}
