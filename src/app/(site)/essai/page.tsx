import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { getAsso } from "@/lib/association";
import { time } from "@/lib/format";
import { bookTrial, trialSessions } from "./actions";

export const metadata = { title: "Réserver un cours d'essai" };
export const dynamic = "force-dynamic";

export default async function Trial({ searchParams }: { searchParams: Promise<{ s?: string; origine?: string }> }) {
  const sp = await searchParams;
  const [a, sessions] = await Promise.all([getAsso(), trialSessions()]);
  const open = sessions.filter((x) => !x.full);
  const day = (d: Date) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d);
  return (
    <main className="mx-auto max-w-3xl px-4 py-14">
      <h1 className="text-4xl font-semibold">Réserver un cours d&apos;essai</h1>
      <p className="mt-3 max-w-xl text-lg leading-relaxed text-[#4a5850]">Le premier cours est offert. Choisissez une séance, laissez vos coordonnées : nous vous attendons, tapis prêté.</p>
      {open.length === 0 ? (
        <p className="mt-10 text-[#4a5850]">Aucune séance n&apos;est ouverte à l&apos;essai dans les trois prochaines semaines. <Link href="/#contact" className="underline">Contactez-nous</Link>{a.phone ? ` au ${a.phone}` : ""} : nous trouverons un créneau.</p>
      ) : (
        <ActionForm action={bookTrial} submit="Réserver mon cours d'essai" className="mt-10 space-y-8">
          <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          {sp.origine === "forum" && <input type="hidden" name="origine" value="forum" />}
          <fieldset>
            <legend className="border-b-2 border-[#1c2a24] pb-2 font-display text-xl font-semibold">1. La séance</legend>
            <ul className="divide-y divide-[#dce3da]">
              {open.map((x, i) => (
                <li key={x.id}>
                  <label className="grid cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 has-[:checked]:bg-[#e6efea]">
                    <input type="radio" name="sessionId" value={x.id} required defaultChecked={sp.s ? sp.s === x.id : i === 0} className="translate-y-0.5 accent-[var(--site)]" />
                    <span><span className="block font-semibold">{x.group!.name}</span><span className="block text-sm text-[#5f6e65] first-letter:uppercase">{day(x.start)}{x.group!.facility ? `, ${x.group!.facility.name}` : ""}{x.group!.level ? `, ${x.group!.level.toLowerCase()}` : ""}</span></span>
                    <span className="font-display text-xl font-semibold tabular-nums">{time(x.start)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 w-full border-b-2 border-[#1c2a24] pb-2 font-display text-xl font-semibold">2. Vos coordonnées</legend>
            <label><span className="label">Prénom</span><input name="firstName" required autoComplete="given-name" className="input" /></label>
            <label><span className="label">Nom</span><input name="lastName" required autoComplete="family-name" className="input" /></label>
            <label><span className="label">E-mail</span><input name="email" type="email" required autoComplete="email" className="input" /></label>
            <label><span className="label">Téléphone <span className="font-normal text-[#5f6e65]">(si nous devons vous prévenir)</span></span><input name="phone" type="tel" autoComplete="tel" className="input" /></label>
            <label className="flex items-start gap-2 text-sm text-[#4a5850] sm:col-span-2"><input type="checkbox" name="rgpd" required className="mt-1" /> J&apos;accepte que {a.name} garde mes coordonnées pour ce cours d&apos;essai et pour me proposer d&apos;adhérer ensuite. Elles ne sont jamais transmises à des tiers.</label>
          </fieldset>
        </ActionForm>
      )}
      <p className="mt-10 text-sm text-[#5f6e65]">Déjà convaincu(e) ? <Link href="/adhesion" className="underline">Adhérer en ligne</Link>.</p>
    </main>
  );
}
