import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getAsso } from "@/lib/association";
import { buildPdf, pdfResponse } from "@/lib/pdf";

/** Formulaire de mandat de prélèvement SEPA à faire signer (pré-rempli avec le débiteur). */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "ADMIN") return new Response("Accès refusé", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const a = await getAsso();
  const m = sp.get("m") ? await db.member.findUnique({ where: { id: sp.get("m")! } }) : null;
  const c = sp.get("c") ? await db.client.findUnique({ where: { id: sp.get("c")! } }) : null;
  const name = m ? `${m.firstName} ${m.lastName}` : c?.name ?? "";
  const addr = m ? [m.address, [m.postalCode, m.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : c ? [c.address, [c.postalCode, c.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const pdf = await buildPdf([
    { t: "title", text: "Mandat de prélèvement SEPA" },
    { t: "kv", rows: [["Référence unique du mandat (RUM)", "attribuée par l'association : ______________________"], ["Créancier", `${a.name}\n${[a.address, a.postalCode, a.city].filter(Boolean).join(" ")}`], ["Identifiant créancier SEPA (ICS)", a.sepaIcs || "______________________"]] },
    { t: "p", text: `En signant ce formulaire de mandat, vous autorisez (A) ${a.name} à envoyer des instructions à votre banque pour débiter votre compte, et (B) votre banque à débiter votre compte conformément aux instructions de ${a.name}. Vous bénéficiez du droit d'être remboursé par votre banque selon les conditions décrites dans la convention que vous avez passée avec elle. Une demande de remboursement doit être présentée dans les 8 semaines suivant la date de débit de votre compte pour un prélèvement autorisé.`, size: 9 },
    { t: "p", text: `Vous serez informé(e) du montant et de la date de chaque prélèvement au moins ${a.sepaPrenotifDays || "14"} jours avant l'échéance.`, size: 9 },
    { t: "kv", rows: [["Nom du débiteur", name || "______________________________"], ["Adresse", addr || "______________________________"], ["IBAN", "__ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __ __"], ["BIC", "___________"], ["Type de paiement", "[  ] Récurrent / répétitif      [  ] Ponctuel"], ["Objet", "Cotisations et cours de l'association"]] },
    { t: "kv", rows: [["Fait à", "______________________"], ["Le", "______________________"]] },
    { t: "sign", label: "Signature du titulaire du compte :" },
    { t: "p", text: "Joindre un RIB. Vos droits concernant ce mandat sont expliqués dans un document que vous pouvez obtenir auprès de votre banque. Les informations recueillies sont nécessaires à la gestion des prélèvements et sont conservées pendant la durée du mandat et 13 mois après le dernier prélèvement.", size: 8, color: [0.4, 0.4, 0.45] },
  ]);
  return pdfResponse(pdf, "mandat-sepa.pdf");
}
