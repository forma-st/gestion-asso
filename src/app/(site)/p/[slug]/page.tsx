import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";

/** Page libre du site (texte simple : # titre, ## sous-titre, - liste, lignes vides = paragraphes). */
export default async function SitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await db.page.findUnique({ where: { slug } });
  const a = await getAsso();
  if (!p?.published) {
    if (slug !== "mentions-legales") notFound();
    return <Body title="Mentions légales et données personnelles" body={`${a.name}, association loi 1901${a.rna ? ` (${a.rna})` : ""}, ${[a.address, a.postalCode, a.city].filter(Boolean).join(" ")}.\nDirecteur de la publication : ${a.president || "le président de l'association"}.\n\n## Données personnelles\nLes informations recueillies lors de l'adhésion servent uniquement à la gestion de l'association (adhésions, cours, assurance, fédération). Elles sont conservées pendant la durée de l'adhésion puis 3 ans, les pièces comptables 10 ans.\nVous pouvez demander l'accès, la rectification ou l'effacement de vos données : ${a.email || "auprès du bureau"}. Vous pouvez aussi saisir la CNIL (cnil.fr).\n\n## Cookies\nCe site n'utilise qu'un cookie technique de connexion, sans traceur publicitaire.`} />;
  }
  return <Body title={p.title} body={p.body} />;
}

function Body({ title, body }: { title: string; body: string }) {
  const blocks = body.split(/\n{2,}/);
  return (
    <main className="mx-auto max-w-3xl px-4 py-14">
      <h1 className="text-4xl font-semibold">{title}</h1>
      <div className="mt-8 space-y-4 leading-relaxed text-[#36403c]">
        {blocks.map((b, i) => {
          const lines = b.split("\n");
          const head = lines[0].startsWith("## ") ? <h2 className="pt-4 text-2xl font-semibold">{lines[0].slice(3)}</h2> : null;
          const rest = head ? lines.slice(1) : lines;
          return (
            <div key={i} className="space-y-2">
              {head}
              {rest.length > 0 && (rest.every((l) => l.startsWith("- ")) ? <ul className="list-disc space-y-1 pl-6">{rest.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul> : <p className="whitespace-pre-line">{rest.join("\n")}</p>)}
            </div>
          );
        })}
      </div>
    </main>
  );
}
