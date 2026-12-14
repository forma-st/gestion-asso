"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { byCode, readValues } from "@/lib/questionnaires";
import { logAccess, requireSante, sdb, seal } from "@/lib/sante";

export type Res = { error?: string; ok?: string } | null;
export type Stored = { values: Record<string, number | null>; total: number | null; unit?: string; level: string; detail?: string; alert?: boolean; by: "encadrant" | "personne" };

/** Questionnaire rempli au bilan, avec l'encadrant. */
export async function fillAnswer(bid: string, code: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const q = byCode(code);
  if (!q) return { error: "Questionnaire inconnu." };
  const { values, missing } = readValues(q, f);
  if (missing) return { error: `${missing} question${missing > 1 ? "s" : ""} sans réponse.` };
  const sc = q.score(values);
  await sdb.answer.create({ data: { beneficiaryId: bid, code, filledAt: new Date(), enc: seal({ values, ...sc, by: "encadrant" } satisfies Stored) } });
  await logAccess(u.id, bid, `questionnaire ${q.title}`);
  revalidatePath(`/gestion/sport-sante/${bid}`);
  redirect(`/gestion/sport-sante/${bid}#questionnaires`);
}

/** Lien à usage unique pour que la personne le remplisse chez elle. */
export async function sendLink(bid: string, _: Res, f: FormData): Promise<Res> {
  const u = await requireSante();
  const code = String(f.get("code") ?? "");
  const q = byCode(code);
  if (!q) return { error: "Choisissez un questionnaire." };
  await sdb.answer.create({ data: { beneficiaryId: bid, code, token: randomBytes(18).toString("base64url") } });
  await logAccess(u.id, bid, `lien de questionnaire ${q.title}`);
  revalidatePath(`/gestion/sport-sante/${bid}`);
  return { ok: "Lien créé : copiez-le dans la liste pour l'envoyer." };
}

export async function deleteAnswer(bid: string, aid: string) {
  const u = await requireSante();
  await sdb.answer.deleteMany({ where: { id: aid, beneficiaryId: bid } });
  await logAccess(u.id, bid, "suppression d'un questionnaire");
  revalidatePath(`/gestion/sport-sante/${bid}`);
}
