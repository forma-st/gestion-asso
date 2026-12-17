import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import { createReadStream } from "fs";
import path from "path";
import { Readable } from "stream";
import { randomBytes } from "crypto";

/**
 * Stockage des photos et fichiers.
 * - Vercel Blob (BLOB_READ_WRITE_TOKEN) : envoi direct depuis le navigateur, sans limite de taille côté serveur. Recommandé en production.
 * - Sinon : disque local (dossier STORAGE_DIR, par défaut ./storage) — pour un serveur classique ou les essais en local.
 */
/**
 * Jeton Vercel Blob : BLOB_READ_WRITE_TOKEN, ou une variable *_READ_WRITE_TOKEN
 * si un autre préfixe a été choisi en connectant le Blob Store au projet.
 */
export function blobToken(): string | undefined {
  if (process.env.BLOB_READ_WRITE_TOKEN) return process.env.BLOB_READ_WRITE_TOKEN;
  for (const [k, v] of Object.entries(process.env)) if (k.endsWith("_READ_WRITE_TOKEN") && v?.startsWith("vercel_blob_rw_")) return v;
  return undefined;
}
export const isBlobConfigured = () => Boolean(blobToken());
/** Sur Vercel le disque n'est pas accessible en écriture : sans Blob, aucun fichier ne peut être stocké. */
export const onVercelWithoutBlob = () => Boolean(process.env.VERCEL) && !isBlobConfigured();
export const NO_BLOB_MESSAGE = "Stockage des fichiers non configuré : connectez un Blob Store au projet Vercel (onglet Storage) puis redéployez.";
const ROOT = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR || "storage");
const LOCAL_PREFIX = "/api/fichiers/";

export const safeName = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "-").slice(-120) || "fichier";

export async function saveLocal(folder: string, name: string, bytes: Uint8Array) {
  if (onVercelWithoutBlob()) throw new Error(NO_BLOB_MESSAGE);
  const rel = path.posix.join(folder.replace(/[^\w-]/g, ""), `${randomBytes(9).toString("base64url")}-${safeName(name)}`);
  const full = path.join(/* turbopackIgnore: true */ ROOT(), rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
  return LOCAL_PREFIX + rel;
}

/** Chemin disque d'une URL locale (refuse toute sortie du dossier de stockage). */
export function localPath(url: string) {
  if (!url.startsWith(LOCAL_PREFIX)) return null;
  const full = path.resolve(/* turbopackIgnore: true */ ROOT(), decodeURIComponent(url.slice(LOCAL_PREFIX.length)));
  return full.startsWith(ROOT() + path.sep) ? full : null;
}

export async function readLocal(url: string) {
  const p = localPath(url);
  return p ? readFile(p) : null;
}

/** Flux de lecture d'un fichier (local ou Blob). */
export async function openStream(url: string): Promise<ReadableStream<Uint8Array> | null> {
  const p = localPath(url);
  if (p) return Readable.toWeb(createReadStream(p)) as ReadableStream<Uint8Array>;
  if (/^https:\/\/[\w.-]+\.blob\.vercel-storage\.com\//.test(url)) {
    const r = await fetch(url);
    return r.ok ? r.body : null;
  }
  return null;
}

export async function deleteStored(urls: (string | null | undefined)[]) {
  const list = urls.filter((u): u is string => !!u);
  const blobs = list.filter((u) => u.includes(".blob.vercel-storage.com/"));
  if (blobs.length && isBlobConfigured()) {
    const { del } = await import("@vercel/blob");
    for (let i = 0; i < blobs.length; i += 500) await del(blobs.slice(i, i + 500), { token: blobToken() }).catch((e) => console.error("Suppression Blob :", e));
  }
  for (const u of list) {
    const p = localPath(u);
    if (p) await unlink(p).catch(() => {});
  }
}

/** Dossiers de données personnelles sensibles : jamais servis directement, seulement via une route qui vérifie les droits. */
export const SENSITIVE_FOLDERS = new Set(["sante", "intervenants"]);
const MAGIC: [string, number[]][] = [["application/pdf", [0x25, 0x50, 0x44, 0x46]], ["image/jpeg", [0xff, 0xd8, 0xff]], ["image/png", [0x89, 0x50, 0x4e, 0x47]], ["image/webp", [0x52, 0x49, 0x46, 0x46]]];
/** Type réel d'un fichier d'après ses premiers octets (PDF, JPEG, PNG, WebP), sinon null. */
export function sniffType(b: Uint8Array) {
  return MAGIC.find(([, sig]) => sig.every((x, i) => b[i] === x))?.[0] ?? null;
}

/** Enregistre un fichier envoyé par formulaire (Blob en production, disque en local). 8 Mo max.
 *  Dossiers sensibles : PDF ou image uniquement, et stockage privé quand le Blob Store le permet. */
export async function storeFile(folder: string, file: File) {
  if (file.size > 8_000_000) throw new Error("Fichier trop lourd (8 Mo maximum).");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sensitive = SENSITIVE_FOLDERS.has(folder);
  const sniffed = sniffType(bytes);
  if (sensitive && !sniffed) throw new Error("Format non accepté : envoyez un PDF ou une photo (JPEG, PNG).");
  if (isBlobConfigured()) {
    const { put } = await import("@vercel/blob");
    const opts = { addRandomSuffix: true, token: blobToken(), contentType: sniffed ?? (file.type || undefined) };
    if (sensitive) {
      try { return (await put(`${folder}/${safeName(file.name)}`, Buffer.from(bytes), { ...opts, access: "private" })).url; }
      catch (e) { console.warn("Blob privé indisponible (Blob Store public ?), envoi en accès public :", (e as Error).message); }
    }
    return (await put(`${folder}/${safeName(file.name)}`, Buffer.from(bytes), { ...opts, access: "public" })).url;
  }
  return saveLocal(folder, file.name, bytes);
}

/** Lit un fichier sensible (local, Blob privé ou public) pour le servir après contrôle des droits. */
export async function openSensitive(url: string): Promise<{ stream: ReadableStream<Uint8Array>; type: string } | null> {
  if (url.startsWith(LOCAL_PREFIX)) {
    const st = await openStream(url);
    const ext = url.split(".").pop()?.toLowerCase();
    return st ? { stream: st, type: ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "application/octet-stream" } : null;
  }
  if (!/^https:\/\/[\w.-]+\.blob\.vercel-storage\.com\//.test(url)) return null;
  const { get } = await import("@vercel/blob");
  for (const access of ["private", "public"] as const) {
    const r = await get(url, { access, token: blobToken() }).catch(() => null);
    if (r && "stream" in r && r.stream) return { stream: r.stream as ReadableStream<Uint8Array>, type: r.blob?.contentType || "application/octet-stream" };
  }
  return null;
}
