"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dayOk, s } from "@/lib/forms";
import { fromParis } from "@/lib/format";
import { storeFile } from "@/lib/storage";
import { defaultDeadlines, docById, renderDoc } from "@/lib/officialDocs";

export type Res = { error?: string; ok?: string } | null;
const done = () => { revalidatePath("/gestion/secretariat"); revalidatePath("/gestion/documents"); };

/** Génère le document et l'enregistre dans le registre, avec sa visibilité (bureau, intervenants, adhérents, public). */
export async function saveDoc(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const def = docById(id);
  if (!def) return { error: "Document inconnu." };
  const params: Record<string, string> = {};
  for (const p of def.params) params[p.k] = s(f, p.k, 3000) ?? "";
  const { pdf, title } = await renderDoc(id, params);
  const vis = ["BUREAU", "INTERVENANTS", "ADHERENTS", "PUBLIC"].includes(s(f, "visibility") ?? "") ? s(f, "visibility")! : "BUREAU";
  try {
    const url = await storeFile("documents", new File([new Uint8Array(pdf)], `${title}.pdf`, { type: "application/pdf" }));
    await db.document.create({ data: { title, category: def.category, fileUrl: url, visibility: vis, notes: "Généré depuis le Secrétariat" } });
  } catch (e) { return { error: (e as Error).message }; }
  done();
  return { ok: vis === "BUREAU" ? "Enregistré dans les documents (bureau)." : `Enregistré et partagé avec ${{ INTERVENANTS: "les intervenants", ADHERENTS: "tous les adhérents", PUBLIC: "le public (site)" }[vis]}.` };
}

export async function addDeadline(_: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 200), d = s(f, "dueDate");
  if (!title || !dayOk(d)) return { error: "Intitulé et date requis." };
  await db.deadline.create({ data: { title, dueDate: fromParis(d!, "10:00"), category: s(f, "category") ?? "AUTRE", recurrence: s(f, "recurrence") === "AUCUNE" ? "AUCUNE" : "ANNUELLE", notes: s(f, "notes", 500), docKind: s(f, "docKind") } });
  done();
  return { ok: "Échéance ajoutée." };
}

export async function updateDeadline(id: string, _: Res, f: FormData): Promise<Res> {
  await requireAdmin();
  const title = s(f, "title", 200), d = s(f, "dueDate");
  if (!title || !dayOk(d)) return { error: "Intitulé et date requis." };
  await db.deadline.update({ where: { id }, data: { title, dueDate: fromParis(d!, "10:00"), notes: s(f, "notes", 500) } });
  done();
  return { ok: "Échéance modifiée." };
}

/** Échéance faite : une échéance annuelle se reporte d'un an. */
export async function completeDeadline(id: string) {
  await requireAdmin();
  const r = await db.deadline.updateMany({ where: { id, doneAt: null }, data: { doneAt: new Date() } });
  if (!r.count) return done();
  const d = await db.deadline.findUniqueOrThrow({ where: { id } });
  if (d.recurrence === "ANNUELLE") {
    const next = new Date(d.dueDate); next.setUTCFullYear(next.getUTCFullYear() + 1);
    await db.deadline.create({ data: { title: d.title, category: d.category, dueDate: next, recurrence: d.recurrence, docKind: d.docKind, notes: d.notes } });
  }
  done();
}

export async function deleteDeadline(id: string) { await requireAdmin(); await db.deadline.delete({ where: { id } }); done(); }

export async function createDefaultDeadlines() {
  await requireAdmin();
  if (await db.deadline.count()) return;
  const now = new Date();
  const start = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const list = defaultDeadlines(start).map((d) => (d.dueDate < now ? { ...d, dueDate: new Date(Date.UTC(d.dueDate.getUTCFullYear() + 1, d.dueDate.getUTCMonth(), d.dueDate.getUTCDate(), 10)) } : d));
  await db.deadline.createMany({ data: list });
  done();
}
