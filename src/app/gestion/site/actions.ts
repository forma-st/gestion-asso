"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, num, s } from "@/lib/forms";
import { storeFile } from "@/lib/storage";

export type Res = { error?: string; ok?: string } | null;
const slugify = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function savePage(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 120);
  if (!title) return { error: "Titre requis." };
  const slug = slugify(s(f, "slug", 60) ?? title);
  const clash = await db.page.findUnique({ where: { slug } });
  if (clash && clash.id !== id) return { error: "Une page porte déjà cette adresse." };
  const data = { title, slug, body: s(f, "body", 20000) ?? "", position: num(f, "position") ?? 0, published: bool(f, "published") };
  if (id) await db.page.update({ where: { id }, data }); else await db.page.create({ data });
  revalidatePath("/", "layout");
  return { ok: "Page enregistrée." };
}
export async function deletePage(id: string) { await requireAdmin(); await db.page.delete({ where: { id } }); revalidatePath("/", "layout"); }

export async function saveNews(id: string | null, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 160), body = s(f, "body", 5000);
  if (!title || !body) return { error: "Titre et texte requis." };
  let imageUrl = s(f, "imageUrl", 500);
  const img = f.get("image");
  if (img instanceof File && img.size) { try { imageUrl = await storeFile("site", img); } catch (e) { return { error: (e as Error).message }; } }
  const data = { title, body, imageUrl, published: bool(f, "published") };
  if (id) await db.news.update({ where: { id }, data }); else await db.news.create({ data });
  revalidatePath("/");
  revalidatePath("/gestion/site");
  return { ok: "Actualité publiée." };
}
export async function deleteNews(id: string) { await requireAdmin(); await db.news.delete({ where: { id } }); revalidatePath("/"); revalidatePath("/gestion/site"); }

/** Image d'accueil envoyée depuis l'ordinateur. */
export async function uploadHero(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const img = f.get("hero");
  if (!(img instanceof File) || !img.size) return { error: "Choisissez une image." };
  try {
    const url = await storeFile("site", img);
    const row = await db.setting.findUnique({ where: { key: "asso" } });
    const cur = row ? JSON.parse(row.value) : {};
    await db.setting.upsert({ where: { key: "asso" }, update: { value: JSON.stringify({ ...cur, heroImage: url }) }, create: { key: "asso", value: JSON.stringify({ heroImage: url }) } });
  } catch (e) { return { error: (e as Error).message }; }
  revalidatePath("/", "layout");
  return { ok: "Image mise à jour." };
}
