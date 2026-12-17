import { getAsso } from "./association";

/**
 * Envoi d'e-mails aux clients.
 * - RESEND_API_KEY + MAIL_FROM : envoi réel via Resend (https://resend.com, offre gratuite 3 000 e-mails/mois).
 * - sinon : mode simulation, l'e-mail est seulement enregistré dans l'historique de la prestation.
 */
export const isMailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Texte brut -> HTML simple (paragraphes, liens cliquables). */
export function textToHtml(text: string, signature: string) {
  const body = escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#2f5d50">$1</a>')
    .split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`).join("");
  return `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1c2a24;max-width:600px">${body}<p style="margin-top:24px;color:#71717a;font-size:13px">${escapeHtml(signature)}</p></div>`;
}

export async function sendMail(m: { to: string; subject: string; text: string; replyTo?: string | null; attachments?: { filename: string; content: Buffer }[] }) {
  const c = await getAsso();
  const to = m.to.trim();
  let status = "SIMULE";
  let error: string | null = null;
  if (!to) {
    status = "ERREUR";
    error = "Pas d'adresse e-mail.";
  } else if (isMailConfigured()) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.MAIL_FROM,
          to: [to],
          reply_to: m.replyTo || c.email || undefined,
          subject: m.subject,
          text: m.text,
          html: textToHtml(m.text, [c.name, c.phone, c.website].filter(Boolean).join(" · ")),
          attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
        }),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      status = "ENVOYE";
    } catch (e) {
      status = "ERREUR";
      error = (e as Error).message.slice(0, 500);
    }
  }
  return { status, error };

}

type Mail = { to: string; subject: string; text: string; replyTo?: string | null };
/**
 * Envoi groupé (annonces, campagne de réinscription, relances, annulations) : jusqu'à 100 e-mails par appel Resend,
 * au lieu d'un appel par personne. Respecte la limite de débit de Resend (nouvel essai après une pause en cas de 429).
 */
export async function sendMails(list: Mail[]): Promise<{ status: string; error: string | null }[]> {
  const out: { status: string; error: string | null }[] = list.map((m) => (m.to.trim() ? { status: "SIMULE", error: null } : { status: "ERREUR", error: "Pas d'adresse e-mail." }));
  if (!isMailConfigured()) return out;
  const c = await getAsso();
  const signature = [c.name, c.phone, c.website].filter(Boolean).join(" · ");
  const idx = list.map((m, i) => (m.to.trim() ? i : -1)).filter((i) => i >= 0);
  for (let k = 0; k < idx.length; k += 100) {
    const part = idx.slice(k, k + 100);
    const body = JSON.stringify(part.map((i) => ({ from: process.env.MAIL_FROM, to: [list[i].to.trim()], reply_to: list[i].replyTo || c.email || undefined, subject: list[i].subject, text: list[i].text, html: textToHtml(list[i].text, signature) })));
    let res: Response | null = null, err = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        res = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body });
        if (res.status !== 429) break;
      } catch (e) { err = (e as Error).message; res = null; }
      await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
    }
    const ok = res?.ok ?? false;
    if (!ok && res) err = `${res.status} ${(await res.text()).slice(0, 300)}`;
    for (const i of part) out[i] = ok ? { status: "ENVOYE", error: null } : { status: "ERREUR", error: err.slice(0, 500) || "Envoi impossible." };
    if (k + 100 < idx.length) await new Promise((r) => setTimeout(r, 600)); // ~2 appels par seconde maximum
  }
  return out;
}
