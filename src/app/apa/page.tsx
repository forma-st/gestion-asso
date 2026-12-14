import Link from "next/link";
import { getAsso } from "@/lib/association";
import { LOCAL, PATHOLOGIES } from "@/lib/sante";

export const metadata = { title: "Activité physique adaptée" };

const STEPS = [
  { when: "Avant", title: "Un premier contact", text: "Avec ou sans ordonnance. Votre médecin peut prescrire une activité physique adaptée ; vous pouvez aussi venir par la Maison Sport-Santé ou de vous-même." },
  { when: "Semaine 0", title: "Le bilan d'entrée", text: "Une heure avec l'encadrante : quelques questions sur votre santé et vos habitudes, puis des tests simples (marche, lever de chaise, équilibre, souplesse)." },
  { when: "12 semaines", title: "Les séances", text: "Deux séances par semaine en petit groupe, yoga adapté à vos limites du jour. À chaque séance, on note votre effort et votre ressenti." },
  { when: "3 et 6 mois", title: "Le point d'étape", text: "Les mêmes tests, pour voir le chemin parcouru. Avec votre accord, votre médecin reçoit un compte rendu ; vous en gardez une copie." },
];

export default async function Apa() {
  const a = await getAsso();
  return (
    <>
      <section className="mx-auto max-w-5xl px-5 pt-14 pb-10 sm:pt-20">
        <h1 className="max-w-3xl font-[family-name:var(--font-display)] text-[2.1rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl">Une activité physique adaptée à votre santé, encadrée près de chez vous</h1>
        <p className="mt-5 max-w-2xl text-[#4d625c]">Maladie chronique, douleurs, surpoids, reprise après un traitement ou simple envie de bouger sans se faire mal : {a.shortName || a.name} propose un programme de yoga adapté, avec un bilan au départ et un suivi régulier.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/apa/demande" className="rounded-full bg-[#1d5e50] px-6 py-3 font-semibold text-[#fff] hover:bg-[#174c41]">Demander un premier rendez-vous</Link>
          {a.phone && <a href={`tel:${a.phone.replace(/\s/g, "")}`} className="rounded-full border border-[#1d5e50] px-6 py-3 font-semibold text-[#1d5e50] hover:bg-[#e3ece9]">Appeler le {a.phone}</a>}
        </div>
      </section>

      {/* le parcours est une vraie séquence dans le temps : la frise en est le cœur visuel */}
      <section id="parcours" aria-labelledby="parcours-t" className="border-y border-[#d6e1dd] bg-[#fff]">
        <div className="mx-auto max-w-5xl px-5 py-14">
          <h2 id="parcours-t" className="font-[family-name:var(--font-display)] text-2xl font-semibold">Le parcours</h2>
          <ol className="relative mt-10 grid gap-10 sm:grid-cols-4 sm:gap-6">
            <span aria-hidden className="absolute top-[0.55rem] right-0 left-0 hidden h-px bg-[#9fbab2] sm:block" />
            <span aria-hidden className="absolute top-0 bottom-0 left-[0.55rem] w-px bg-[#9fbab2] sm:hidden" />
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative pl-9 sm:pt-9 sm:pl-0">
                <span aria-hidden className={`absolute top-0 left-0 h-[1.1rem] w-[1.1rem] rounded-full border-2 border-[#1d5e50] bg-[#fff]`} />
                <p className="text-sm font-semibold text-[#1d5e50]">{s.when}</p>
                <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-[15px] text-[#4d625c]">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-12 px-5 py-16 md:grid-cols-2">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold">Pour qui</h2>
          <p className="mt-3 text-[#4d625c]">Toute personne dont la santé demande une pratique encadrée, par exemple :</p>
          <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {Object.values(PATHOLOGIES).map((p) => <li key={p.label} className="border-b border-[#e1e9e6] pb-1.5">{p.label}</li>)}
          </ul>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold">Votre sécurité</h2>
          <ul className="mt-4 space-y-3 text-[#33473f]">
            <li>Un questionnaire de santé avant de commencer ; au moindre doute, nous vous orientons vers votre médecin.</li>
            <li>Des groupes de huit personnes au plus, des postures toujours proposées avec une variante (chaise, mur, coussins).</li>
            <li>Une encadrante formée au sport santé (Prescri&apos;forme).</li>
            <li>Vos données de santé sont chiffrées, réservées à vos encadrants, et effacées à votre demande.</li>
          </ul>
        </div>
      </section>

      <section id="medecins" aria-labelledby="med-t" className="bg-[#17302b] text-[#e4ece9]">
        <div className="mx-auto grid max-w-5xl gap-10 px-5 py-14 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div>
            <h2 id="med-t" className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[#fff]">Médecins : prescrire chez nous</h2>
            <p className="mt-4">Utilisez le formulaire national de prescription d&apos;activité physique adaptée (arrêté du 28 décembre 2023), en précisant les limitations fonctionnelles et les contre-indications éventuelles.</p>
            <p className="mt-3">Nous accueillons les personnes sans limitation ou avec une limitation minime, et en lien avec une équipe de soins pour une limitation modérée. Au-delà, nous vous orientons vers un professionnel de santé.</p>
            <p className="mt-3">Avec l&apos;accord du patient, vous recevez un compte rendu après le bilan d&apos;entrée et en fin de programme : assiduité, tolérance, évolution des tests.</p>
          </div>
          <div className="space-y-5 text-[15px]">
            {LOCAL.map((l) => (
              <div key={l.name}>
                <p className="font-semibold text-[#fff]">{l.name}</p>
                <p className="opacity-80">{l.role}</p>
                <p><a href={`tel:${l.phone.replace(/\s/g, "")}`} className="underline-offset-2 hover:underline">{l.phone}</a>, <a href={`mailto:${l.email}`} className="underline-offset-2 hover:underline">{l.email}</a></p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
