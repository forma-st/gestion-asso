import { getAsso } from "@/lib/association";
import { ageAt, date } from "@/lib/format";
import { type Block, buildPdf, pdfResponse } from "@/lib/pdf";
import { type Assess, type Log, type Person, KINDS, LEVELS, LIMITS, PATHOLOGIES, TESTS, bmi, logAccess, requireSante, sdb, unseal } from "@/lib/sante";

const grey: [number, number, number] = [0.4, 0.4, 0.45];
const t = (s: string) => s.replace(/≥/g, ">=").replace(/≤/g, "<=");
const n = (v: number | null | undefined, u = "") => (v == null ? "-" : `${String(v).replace(".", ",")}${u ? ` ${u}` : ""}`);

/** Documents du suivi sport santé : consentement, bilan, compte rendu au prescripteur, attestation. Réservés aux encadrants habilités. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; doc: string }> }) {
  const u = await requireSante();
  const { id, doc } = await params;
  const b = await sdb.beneficiary.findUnique({ where: { id }, include: { assessments: { orderBy: { date: "asc" } }, logs: { orderBy: { date: "asc" } } } });
  if (!b) return new Response("Introuvable", { status: 404 });
  const a = await getAsso();
  const p = unseal<Person>(b.enc);
  const who = `${p.firstName} ${p.lastName}`;
  const age = ageAt(p.birthDate ? new Date(p.birthDate) : null);
  const ident: [string, string][] = [["Nom", who], ...(p.birthDate ? [["Date de naissance", `${date(new Date(p.birthDate))}${age != null ? ` (${age} ans)` : ""}`] as [string, string]] : [])];
  const bilans = b.assessments.filter((x) => x.kind !== "PREALABLE").map((x) => ({ ...x, d: unseal<Assess>(x.enc) }));
  const logs = b.logs.map((l) => ({ ...l, d: unseal<Log>(l.enc) }));
  const present = logs.filter((l) => l.present);
  const signs: Block[] = [{ t: "p", text: `${u.name}, encadrant(e) en activité physique adaptée`, size: 9, color: grey }, { t: "sign", label: `Fait à ${a.city || "..."}, le ${date(new Date())}` }];
  const testRows = (list: typeof bilans) => TESTS.filter((x) => list.some((y) => y.d.tests[x.k] != null)).map((x) => [`${x.label} (${x.unit})`, ...list.map((y) => n(y.d.tests[x.k]))]);
  let blocks: Block[];
  let file: string;

  if (doc === "consentement") {
    file = `consentement-${p.lastName}`;
    blocks = [
      { t: "title", text: "Consentement au suivi en activité physique adaptée" },
      { t: "kv", rows: ident },
      { t: "p", text: `L'association ${a.name} propose un programme d'activité physique adaptée encadré. Pour l'adapter à votre santé et suivre vos progrès, l'encadrant(e) enregistre des informations vous concernant : prescription, pathologies et traitements utiles à l'encadrement, réponses aux questionnaires, résultats des tests physiques, présence et ressenti à chaque séance.` },
      { t: "p", text: "Ces données sont chiffrées et réservées aux encadrants qui vous suivent ; chaque consultation est tracée. Elles ne sont ni vendues ni utilisées à d'autres fins. Elles sont conservées pendant le suivi puis 3 ans, sauf demande d'effacement de votre part." },
      { t: "p", text: "Vous pouvez à tout moment y accéder, les faire rectifier, demander leur effacement ou retirer ce consentement, auprès de l'encadrant(e) ou du bureau de l'association." },
      { t: "space", h: 6 },
      { t: "p", text: "[  ] J'accepte l'enregistrement de mes données de santé pour mon suivi (article 9 du RGPD).", bold: true },
      { t: "p", text: `[  ] J'accepte que des comptes rendus de mon suivi soient transmis à mon médecin prescripteur${p.prescriber ? ` (${p.prescriber})` : ""}, avec une copie pour moi (article D.1172-5 du code de la santé publique).`, bold: true },
      { t: "space", h: 16 },
      { t: "p", text: `Signature de ${who}${p.consentBy ? ` ou de ${p.consentBy}` : ""}`, size: 9, color: grey },
      { t: "sign", label: `Fait à ${a.city || "..."}, le ..................` },
    ];
  } else if (doc === "bilan") {
    const one = bilans.find((x) => x.id === new URL(req.url).searchParams.get("a")) ?? bilans.at(-1);
    if (!one) return new Response("Aucun bilan", { status: 404 });
    const d = one.d, ctx = { sex: p.sex, age, height: d.height, weight: d.weight };
    file = `bilan-${p.lastName}-${one.date.toISOString().slice(0, 10)}`;
    blocks = [
      { t: "title", text: `${KINDS[one.kind]} du ${date(one.date)}` },
      { t: "kv", rows: [...ident, ["Pathologies", p.pathologies.map((k) => PATHOLOGIES[k]?.label).filter(Boolean).join(", ") || "-"]] },
      ...(d.qaap ? [{ t: "p", text: `Q-AAP+ : ${d.qaap.some(Boolean) ? `réponse « oui » aux questions ${d.qaap.map((y, i) => (y ? i + 1 : 0)).filter(Boolean).join(", ")} : avis médical requis avant l'activité.` : "aucune réponse positive."}` } as Block] : []),
      { t: "kv", rows: [
        ["Activité habituelle", `${n(d.vigorous)} fois 20 min intense, ${n(d.moderate)} fois 30 min modérée par semaine${d.vigorous != null || d.moderate != null ? ((d.vigorous ?? 0) >= 3 || (d.moderate ?? 0) >= 5 ? " (suffisamment actif)" : " (insuffisamment actif)") : ""}`],
        ...(d.ricci != null ? [["Score Ricci et Gagnon", `${d.ricci}${d.ricci < 16 ? " (inactif)" : " (actif)"}`] as [string, string]] : []),
        ...(d.stage ? [["Motivation", d.stage] as [string, string]] : []),
        ["Douleur habituelle", n(d.pain, "/ 10")],
        ["Mesures", `taille ${n(d.height, "cm")}, poids ${n(d.weight, "kg")}, IMC ${n(bmi(d.height, d.weight))}, tour de taille ${n(d.waist, "cm")}, FC repos ${n(d.hrRest)}, SpO2 ${n(d.spo2, "%")}`],
      ] },
      { t: "table", head: ["Test", "Résultat", "Ressenti", "Repère"], widths: [170, 70, 70, 185], rows: TESTS.filter((x) => d.tests[x.k] != null).map((x) => [x.label, n(d.tests[x.k], x.unit), d.feel?.[x.k] ?? "", t((x.flag?.(d.tests[x.k]!, ctx)) ?? "")]) },
      ...(d.comment ? [{ t: "p", text: `Observations : ${d.comment}` } as Block] : []),
      { t: "space", h: 14 }, ...signs,
    ];
  } else if (doc === "compte-rendu") {
    const first = bilans[0], last = bilans.length > 1 ? bilans.at(-1)! : null;
    const incidents = logs.filter((l) => l.d.incident);
    const tol = present.map((l) => l.d.tolerance).filter(Boolean);
    file = `compte-rendu-${p.lastName}`;
    blocks = [
      { t: "title", text: "Compte rendu d'activité physique adaptée" },
      { t: "p", text: `À l'attention de ${p.prescriber || "du médecin prescripteur"}${p.prescriberContact ? `, ${p.prescriberContact}` : ""}`, bold: true },
      { t: "p", text: "Transmis avec l'accord de la personne, qui en reçoit une copie (article D.1172-5 du code de la santé publique).", size: 9, color: grey },
      { t: "kv", rows: [...ident,
        ["Prescription", `${p.prescriptionDate ? `du ${date(new Date(p.prescriptionDate))}` : "-"}${p.prescriptionMonths ? `, ${p.prescriptionMonths} mois` : ""}`],
        ["Pathologies", p.pathologies.map((k) => PATHOLOGIES[k]?.label).filter(Boolean).join(", ") || "-"],
        ["Limitations", LIMITS.map((l) => `${l.label.toLowerCase()} : ${LEVELS[p.limits[l.k]].toLowerCase()}`).join(" ; ")],
        ["Programme", `${b.startAt ? `depuis le ${date(b.startAt)}` : "-"}, cours de yoga adapté encadré`],
        ["Assiduité", logs.length ? `${present.length} séance(s) suivie(s) sur ${logs.length} prévue(s) (${Math.round((present.length / logs.length) * 100)} %)` : "-"],
        ["Tolérance", tol.length ? `${tol.filter((x) => x === "Bonne").length} bonne(s), ${tol.filter((x) => x === "Moyenne").length} moyenne(s), ${tol.filter((x) => x === "Mauvaise").length} mauvaise(s)` : "non renseignée"],
      ] },
      ...(first ? [{ t: "table", head: ["Test", `${KINDS[first.kind]} (${date(first.date)})`, ...(last ? [`${KINDS[last.kind]} (${date(last.date)})`] : [])], widths: last ? [195, 150, 150] : [245, 250], rows: testRows(last ? [first, last] : [first]) } as Block] : [{ t: "p", text: "Aucun bilan enregistré à ce jour." } as Block]),
      { t: "p", text: incidents.length ? `Incidents signalés : ${incidents.map((l) => `${date(l.date)} : ${l.d.incident}`).join(" ; ")}.` : "Aucun incident signalé pendant les séances." },
      ...(last?.d.comment ?? first?.d.comment ? [{ t: "p", text: `Observations : ${last?.d.comment ?? first?.d.comment}` } as Block] : []),
      ...(p.goals ? [{ t: "p", text: `Objectifs de la personne : ${p.goals}` } as Block] : []),
      { t: "p", text: "Propositions : ........................................................................................................................................" },
      { t: "space", h: 14 }, ...signs,
    ];
  } else if (doc === "attestation") {
    file = `attestation-suivi-${p.lastName}`;
    blocks = [
      { t: "title", text: "Attestation de suivi" },
      { t: "p", text: `L'association ${a.name} atteste que ${who} a participé à son programme d'activité physique adaptée${b.startAt ? ` depuis le ${date(b.startAt)}` : ""} : ${present.length} séance(s) encadrée(s)${present.length ? `, du ${date(present[0].date)} au ${date(present.at(-1)!.date)}` : ""}.` },
      { t: "p", text: "Cette attestation peut être présentée à un médecin, une mutuelle ou un organisme de prise en charge.", size: 9, color: grey },
      { t: "space", h: 20 }, ...signs,
    ];
  } else return new Response("Document inconnu", { status: 404 });

  await logAccess(u.id, id, `document ${doc}`);
  return pdfResponse(await buildPdf(blocks, { footer: "Document confidentiel : contient des données de santé." }), `${file}.pdf`);
}
