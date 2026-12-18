/**
 * Passe en stockage privé les documents de santé des adhérents et les justificatifs des intervenants
 * envoyés avant le stockage privé (ils restent lisibles par toute personne qui connaît leur lien).
 *
 * Usage :
 *   npm run documents-prives               état des lieux, ne change rien
 *   npm run documents-prives -- --appliquer  copie chaque fichier en privé, met la fiche à jour, puis supprime l'ancien
 *
 * La base et le stockage visés sont ceux de DATABASE_URL et BLOB_READ_WRITE_TOKEN dans .env.
 * Pour viser la production sans toucher à .env :
 *   npx vercel env pull --environment=production .env.production   (fichier ignoré par git)
 *   DOTENV_CONFIG_PATH=.env.production npm run documents-prives
 *   puis supprimer .env.production.
 * Les fichiers stockés sur disque (sans Vercel Blob) sont déjà protégés par la vérification des droits : ils sont ignorés.
 * On peut relancer le script autant de fois que nécessaire : un fichier déjà privé est laissé tel quel.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { blobToken, isBlobConfigured, sniffType } from "../src/lib/storage";

const db = new PrismaClient();
const apply = process.argv.includes("--appliquer");
const isBlob = (u: string) => /^https:\/\/[\w.-]+\.blob\.vercel-storage\.com\//.test(u);

/** Le fichier est-il lisible sans être connecté ? C'est la vraie question, quel que soit le type de stockage. */
async function isPublic(url: string) {
  const r = await fetch(url, { method: "HEAD", cache: "no-store" }).catch(() => null);
  return !!r && r.ok;
}

type Item = { kind: "sante" | "intervenants"; id: string; label: string; url: string };

async function moveToPrivate(it: Item) {
  const { put, del } = await import("@vercel/blob");
  const r = await fetch(it.url, { cache: "no-store" });
  if (!r.ok) throw new Error(`lecture impossible (${r.status})`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  const type = sniffType(bytes) ?? r.headers.get("content-type") ?? undefined;
  const name = decodeURIComponent(new URL(it.url).pathname.split("/").pop() || "document").replace(/-[A-Za-z0-9]{20,}(?=\.\w+$|$)/, "");
  const fresh = await put(`${it.kind}/${name}`, Buffer.from(bytes), { access: "private", addRandomSuffix: true, token: blobToken(), contentType: type });
  if (it.kind === "sante") await db.member.update({ where: { id: it.id }, data: { healthDocUrl: fresh.url } });
  else await db.credential.update({ where: { id: it.id }, data: { fileUrl: fresh.url } });
  // l'ancien lien public cesse de fonctionner ; s'il est dans un autre Blob Store, le jeton ne permet pas de le supprimer
  await del(it.url, { token: blobToken() }).catch(() => console.log(`    ancien fichier à supprimer à la main dans Vercel (Storage) : ${new URL(it.url).pathname}`));
}

(async () => {
  const members = await db.member.findMany({ where: { healthDocUrl: { not: null } }, select: { id: true, firstName: true, lastName: true, healthDocUrl: true } });
  const creds = await db.credential.findMany({ where: { fileUrl: { not: null } }, select: { id: true, title: true, fileUrl: true, user: { select: { name: true } } } });
  const all: Item[] = [
    ...members.map((m) => ({ kind: "sante" as const, id: m.id, label: `Santé : ${m.firstName} ${m.lastName}`, url: m.healthDocUrl! })),
    ...creds.map((c) => ({ kind: "intervenants" as const, id: c.id, label: `Justificatif : ${c.user.name}, ${c.title}`, url: c.fileUrl! })),
  ];
  const local = all.filter((it) => !isBlob(it.url));
  const blobs = all.filter((it) => isBlob(it.url));
  const exposed: Item[] = [];
  for (const it of blobs) if (await isPublic(it.url)) exposed.push(it);

  console.log(`${all.length} document(s) en tout : ${local.length} sur disque (déjà protégés), ${blobs.length - exposed.length} déjà privé(s), ${exposed.length} encore public(s).`);
  for (const it of exposed) console.log(`  • ${it.label}`);
  if (!exposed.length) { console.log("Rien à faire."); return; }
  if (!apply) { console.log("\nAucun changement fait. Pour les passer en privé : npm run documents-prives -- --appliquer"); return; }
  if (!isBlobConfigured()) { console.log("BLOB_READ_WRITE_TOKEN manquant dans .env : impossible de déplacer les fichiers."); process.exitCode = 1; return; }

  let done = 0;
  for (const it of exposed) {
    try { await moveToPrivate(it); done++; console.log(`  ✓ ${it.label}`); }
    catch (e) {
      const msg = (e as Error).message;
      console.log(`  ✗ ${it.label} : ${msg}`);
      if (/private|access/i.test(msg) && done === 0) {
        console.log("\nLe Blob Store refuse le stockage privé : il a sans doute été créé en accès public.\nCréez un Blob Store privé dans Vercel (onglet Storage), connectez-le au projet, mettez son jeton dans .env, puis relancez.");
        process.exitCode = 1; return;
      }
    }
  }
  console.log(`\n${done} sur ${exposed.length} passé(s) en privé. Les anciens liens ne fonctionnent plus.`);
  if (done < exposed.length) { console.log("Relancez le script pour réessayer ceux qui ont échoué."); process.exitCode = 1; }
})().finally(() => db.$disconnect());
