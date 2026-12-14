"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { dayOk, s } from "@/lib/forms";
import { fromParis, parisParts } from "@/lib/format";
import { deleteStored, storeFile } from "@/lib/storage";
import { norm, readScans, scanList } from "@/lib/plans";

export type Res = { error?: string; ok?: string } | null;
const FAMILIES = ["DEBOUT", "ASSISE", "ALLONGEE", "INVERSION", "TORSION", "RESPIRATION", "RELAXATION", "AUTRE"];

/** Auteur de la fiche ou bureau. */
async function own(planId: string) {
  const u = await requireStaff();
  const p = await db.sessionPlan.findUnique({ where: { id: planId } });
  if (!p || (u.role !== "ADMIN" && p.authorId !== u.id)) throw new Error("Fiche réservée à son auteur et au bureau.");
  return p;
}
const ownItem = async (itemId: string) => {
  const it = await db.planItem.findUnique({ where: { id: itemId }, select: { planId: true } });
  if (!it) throw new Error("Élément introuvable.");
  await own(it.planId);
  return it.planId;
};
const done = (id?: string) => { revalidatePath("/gestion/fiches"); if (id) revalidatePath(`/gestion/fiches/${id}`); };

/** Dessin envoyé en PNG (découpe ou croquis) depuis le navigateur. */
async function storeDrawing(dataUrl: string | null, name: string) {
  if (!dataUrl?.startsWith("data:image/png;base64,")) return null;
  const b = Buffer.from(dataUrl.slice(22), "base64");
  if (b.length > 2_000_000) throw new Error("Dessin trop lourd.");
  return storeFile("postures", new File([new Uint8Array(b)], `${name}.png`, { type: "image/png" }));
}
const files = (f: FormData) => f.getAll("scans").filter((x): x is File => x instanceof File && x.size > 0).slice(0, 6);

/** Bibliothèque : posture la plus proche d'un nom lu ou saisi. */
type Lib = { id: string; name: string; sanskrit: string | null; imageUrl: string | null }[];
const library = () => db.posture.findMany({ select: { id: true, name: true, sanskrit: true, imageUrl: true } });
async function matchPosture(label: string, sanskrit?: string | null, lib?: Lib) {
  const all = lib ?? (await library());
  const a = norm(label), b = sanskrit ? norm(sanskrit) : "";
  return all.find((p) => norm(p.name) === a || (p.sanskrit && (norm(p.sanskrit) === a || (b && norm(p.sanskrit) === b)))) ?? null;
}

async function applyReading(id: string) {
  const p = await db.sessionPlan.findUniqueOrThrow({ where: { id }, include: { _count: { select: { items: true } } } });
  const r = await readScans(scanList(p.scans));
  await db.sessionPlan.update({ where: { id }, data: {
    recognized: r.text ?? p.recognized,
    ...(r.title && p.title.startsWith("Séance du") ? { title: r.title.slice(0, 200) } : {}),
    ...(r.date && dayOk(r.date) ? { date: fromParis(r.date, "12:00") } : {}),
    sequence: p.sequence ?? r.sequence ?? null, theme: p.theme ?? r.theme ?? null, notes: p.notes ?? r.notes ?? null,
  } });
  let pos = p._count.items;
  const lib = await library(); // une seule lecture de la bibliothèque pour toute la fiche
  for (const it of r.items) {
    const m = await matchPosture(it.label, it.sanskrit, lib);
    const d = it.drawing;
    const crop = d && [d.x, d.y, d.w, d.h].every((n) => typeof n === "number" && n >= 0 && n <= 1) ? `${d.page | 0}:${[d.x, d.y, d.w, d.h].map((n) => n.toFixed(3)).join(",")}` : null;
    await db.planItem.create({ data: { planId: id, position: pos++, label: (m?.name ?? it.label).slice(0, 200), postureId: m?.id, imageUrl: m?.imageUrl, duration: it.duration?.slice(0, 80) || null, notes: [it.sanskrit && !m ? it.sanskrit : null, it.notes].filter(Boolean).join(" · ").slice(0, 1000) || null, crop } });
  }
  return r.items.length;
}

export async function createPlan(_: Res, f: FormData): Promise<Res> {
  const u = await requireStaff();
  const day = s(f, "date") ?? parisParts(new Date()).key;
  if (!dayOk(day)) return { error: "Date invalide." };
  let id: string;
  try {
    const urls = [];
    for (const file of files(f)) urls.push(await storeFile("seances", file));
    const groupId = s(f, "groupId");
    const p = await db.sessionPlan.create({ data: { authorId: u.id, groupId, date: fromParis(day, "12:00"), title: s(f, "title", 200) ?? `Séance du ${day.split("-").reverse().join("/")}`, sequence: s(f, "sequence", 200), scans: urls.join("\n") } });
    id = p.id;
    if (urls.length && f.get("read") === "on") await applyReading(id).catch(() => null); // la fiche reste créée si la lecture échoue
  } catch (e) { return { error: (e as Error).message }; }
  done();
  redirect(`/gestion/fiches/${id}`);
}

export async function addScans(id: string, _: Res, f: FormData): Promise<Res> {
  const p = await own(id);
  const list = files(f);
  if (!list.length) return { error: "Choisissez une photo ou un fichier." };
  try {
    const urls = [];
    for (const file of list) urls.push(await storeFile("seances", file));
    await db.sessionPlan.update({ where: { id }, data: { scans: [...scanList(p.scans), ...urls].join("\n") } });
  } catch (e) { return { error: (e as Error).message }; }
  done(id);
  return { ok: list.length > 1 ? `${list.length} pages ajoutées.` : "Page ajoutée." };
}

export async function removeScan(id: string, url: string) {
  const p = await own(id);
  await db.sessionPlan.update({ where: { id }, data: { scans: scanList(p.scans).filter((x) => x !== url).join("\n") } });
  await deleteStored([url]);
  done(id);
}

export async function recognize(id: string, _: Res): Promise<Res> {
  const p = await own(id);
  if (!p.scans) return { error: "Ajoutez d'abord un scan." };
  try {
    const n = await applyReading(id);
    done(id);
    return { ok: n ? `${n} éléments lus. Vérifiez-les ci-dessous.` : "Fiche lue, aucune posture repérée." };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function updatePlan(id: string, _: Res, f: FormData): Promise<Res> {
  await own(id);
  const day = s(f, "date");
  if (!dayOk(day) || !s(f, "title")) return { error: "Intitulé et date requis." };
  await db.sessionPlan.update({ where: { id }, data: { title: s(f, "title", 200)!, date: fromParis(day!, "12:00"), groupId: s(f, "groupId"), sequence: s(f, "sequence", 200), theme: s(f, "theme", 300), notes: s(f, "notes", 4000) } });
  done(id);
  return { ok: "Enregistré." };
}

export async function deletePlan(id: string) {
  const p = await own(id);
  const items = await db.planItem.findMany({ where: { planId: id, postureId: null }, select: { imageUrl: true } });
  await db.sessionPlan.delete({ where: { id } });
  await deleteStored([...scanList(p.scans), ...items.map((i) => i.imageUrl)]);
  done();
  redirect("/gestion/fiches");
}

/** Repartir d'une séance passée : même déroulé, date du jour, sans les scans. */
export async function duplicatePlan(id: string) {
  const u = await requireStaff();
  const p = await own(id);
  const items = await db.planItem.findMany({ where: { planId: id }, orderBy: { position: "asc" } });
  const n = await db.sessionPlan.create({ data: { authorId: u.id, groupId: p.groupId, date: fromParis(parisParts(new Date()).key, "12:00"), title: p.title, sequence: p.sequence, theme: p.theme, notes: p.notes,
    items: { create: items.map(({ postureId, position, label, duration, notes, imageUrl }) => ({ postureId, position, label, duration, notes, imageUrl })) } } });
  done();
  redirect(`/gestion/fiches/${n.id}`);
}

export async function addItem(id: string, _: Res, f: FormData): Promise<Res> {
  await own(id);
  const label = s(f, "label", 200);
  if (!label) return { error: "Nom de la posture ou de l'exercice requis." };
  const m = await matchPosture(label);
  const last = await db.planItem.findFirst({ where: { planId: id }, orderBy: { position: "desc" }, select: { position: true } });
  await db.planItem.create({ data: { planId: id, position: (last?.position ?? -1) + 1, label: m?.name ?? label, postureId: m?.id, imageUrl: m?.imageUrl, duration: s(f, "duration", 80), notes: s(f, "notes", 1000) } });
  done(id);
  return { ok: m ? `${m.name} ajoutée depuis la bibliothèque.` : `${label} ajouté.` };
}

export async function updateItem(itemId: string, _: Res, f: FormData): Promise<Res> {
  const id = await ownItem(itemId);
  const label = s(f, "label", 200);
  if (!label) return { error: "Nom requis." };
  await db.planItem.update({ where: { id: itemId }, data: { label, duration: s(f, "duration", 80), notes: s(f, "notes", 1000) } });
  done(id);
  return { ok: "Enregistré." };
}

export async function moveItem(itemId: string, dir: -1 | 1) {
  const id = await ownItem(itemId);
  const items = await db.planItem.findMany({ where: { planId: id }, orderBy: { position: "asc" }, select: { id: true } });
  const i = items.findIndex((x) => x.id === itemId), j = i + dir;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  await db.$transaction(items.map((x, k) => db.planItem.update({ where: { id: x.id }, data: { position: k } })));
  done(id);
}

export async function deleteItem(itemId: string) {
  const id = await ownItem(itemId);
  const it = await db.planItem.delete({ where: { id: itemId } });
  if (it.imageUrl && !it.postureId) await deleteStored([it.imageUrl]);
  done(id);
}

/** Dessin d'un élément : découpé dans le scan ou tracé au stylet. */
export async function setItemImage(itemId: string, _: Res, f: FormData): Promise<Res> {
  const id = await ownItem(itemId);
  try {
    const url = await storeDrawing(s(f, "image", 3_000_000), "dessin");
    if (!url) return { error: "Tracez ou découpez un dessin." };
    const it = await db.planItem.update({ where: { id: itemId }, data: { imageUrl: url, crop: null } });
    // la posture de la bibliothèque sans dessin le reprend : la prochaine séance arrive illustrée
    if (it.postureId) await db.posture.updateMany({ where: { id: it.postureId, imageUrl: null }, data: { imageUrl: url } });
  } catch (e) { return { error: (e as Error).message }; }
  done(id);
  return { ok: "Dessin enregistré." };
}

/** Garder une posture de la fiche dans la bibliothèque, avec son dessin. */
export async function itemToLibrary(itemId: string) {
  const id = await ownItem(itemId);
  const it = await db.planItem.findUniqueOrThrow({ where: { id: itemId } });
  const p = (await matchPosture(it.label)) ?? (await db.posture.create({ data: { name: it.label, imageUrl: it.imageUrl, cues: it.notes } }));
  await db.planItem.update({ where: { id: itemId }, data: { postureId: p.id } });
  done(id);
  revalidatePath("/gestion/fiches/postures");
}

export async function savePosture(postureId: string | null, _: Res, f: FormData): Promise<Res> {
  await requireStaff();
  const name = s(f, "name", 120);
  if (!name) return { error: "Nom requis." };
  const fam = s(f, "family") ?? "AUTRE";
  try {
    const photo = f.get("photo");
    const img = (await storeDrawing(s(f, "sketch", 3_000_000), name)) ?? (photo instanceof File && photo.size ? await storeFile("postures", photo) : null);
    const data = { name, sanskrit: s(f, "sanskrit", 120), family: FAMILIES.includes(fam) ? fam : "AUTRE", cues: s(f, "cues", 2000), cautions: s(f, "cautions", 2000), ...(img ? { imageUrl: img } : {}) };
    if (postureId) await db.posture.update({ where: { id: postureId }, data });
    else {
      if (await matchPosture(name)) return { error: "Cette posture est déjà dans la bibliothèque." };
      await db.posture.create({ data });
    }
  } catch (e) { return { error: (e as Error).message }; }
  revalidatePath("/gestion/fiches/postures");
  return { ok: postureId ? "Posture mise à jour." : "Posture ajoutée." };
}

export async function deletePosture(postureId: string) {
  const u = await requireStaff();
  if (u.role !== "ADMIN") throw new Error("Suppression réservée au bureau.");
  await db.posture.delete({ where: { id: postureId } });
  revalidatePath("/gestion/fiches/postures");
}
