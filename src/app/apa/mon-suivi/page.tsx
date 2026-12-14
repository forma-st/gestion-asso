import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { date } from "@/lib/format";
import { type Assess, type Log, KINDS, STATUSES, TESTS, sdb, unseal } from "@/lib/sante";

export const metadata = { title: "Mon suivi", robots: { index: false } };

/** Portail de la personne suivie : connexion avec son compte adhérent, lecture seule de sa progression. */
export default async function MonSuivi() {
  const u = await currentUser();
  const wrap = (c: React.ReactNode) => <section className="mx-auto max-w-3xl px-5 py-14"><h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">Mon suivi</h1>{c}</section>;
  if (!u) return wrap(<><p className="mt-3 text-[#4d625c]">Connectez-vous avec le compte de votre adhésion pour voir vos séances et vos progrès.</p><Link href="/connexion?suite=%2Fapa%2Fmon-suivi" className="mt-6 inline-block rounded-full bg-[#1d5e50] px-6 py-3 font-semibold text-[#fff]">Se connecter</Link></>);
  const b = u.memberId ? await sdb.beneficiary.findFirst({ where: { memberId: u.memberId }, include: { assessments: { where: { kind: { not: "PREALABLE" } }, orderBy: { date: "asc" } }, logs: { orderBy: { date: "desc" } } } }) : null;
  if (!b) return wrap(<p className="mt-3 text-[#4d625c]">Aucun programme sport santé n&apos;est rattaché à votre compte. Si vous en suivez un, demandez à votre encadrante de relier votre dossier à votre adhésion.</p>);
  const bilans = b.assessments.map((a) => ({ ...a, d: unseal<Assess>(a.enc) }));
  const logs = b.logs.map((l) => ({ ...l, d: unseal<Log>(l.enc) }));
  const present = logs.filter((l) => l.present);
  const first = bilans[0], last = bilans.length > 1 ? bilans.at(-1)! : null;
  return wrap(
    <div className="mt-6 space-y-10">
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-[#fff] p-5"><dt className="text-sm text-[#4d625c]">Programme</dt><dd className="mt-1 text-lg font-semibold">{STATUSES[b.status]?.label}</dd></div>
        <div className="rounded-2xl bg-[#fff] p-5"><dt className="text-sm text-[#4d625c]">Séances suivies</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{present.length}</dd></div>
        <div className="rounded-2xl bg-[#fff] p-5"><dt className="text-sm text-[#4d625c]">Depuis le</dt><dd className="mt-1 text-lg font-semibold">{b.startAt ? date(b.startAt) : "bilan à venir"}</dd></div>
      </dl>
      {first && (
        <div>
          <h2 className="text-xl font-semibold">Mes tests</h2>
          <ul className="mt-3 divide-y divide-[#e1e9e6]">
            {TESTS.filter((t) => first.d.tests[t.k] != null).map((t) => { const a = first.d.tests[t.k]!, z = last?.d.tests[t.k]; const better = z != null && z !== a ? (z > a) === t.up : null; return (
              <li key={t.k} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <span>{t.label}</span>
                <span className="tabular-nums">{a} {t.unit}{z != null && <> puis <b>{z} {t.unit}</b>{better != null && <span className={better ? "text-[#0f6b4f]" : "text-[#8a5a00]"}> {better ? "en progrès" : "à retravailler"}</span>}</>}</span>
              </li>); })}
          </ul>
          <p className="mt-2 text-sm text-[#4d625c]">{KINDS[first.kind]} du {date(first.date)}{last && `, ${KINDS[last.kind].toLowerCase()} du ${date(last.date)}`}.</p>
        </div>
      )}
      {present.length > 0 && (
        <div>
          <h2 className="text-xl font-semibold">Mes dernières séances</h2>
          <ul className="mt-3 divide-y divide-[#e1e9e6]">{present.slice(0, 8).map((l) => <li key={l.id} className="flex justify-between gap-3 py-2.5"><span>{date(l.date)}</span><span className="text-[#4d625c]">{[l.d.borg != null && `effort ${l.d.borg}/20`, l.d.pain != null && `douleur ${l.d.pain}/10`].filter(Boolean).join(", ")}</span></li>)}</ul>
        </div>
      )}
      <p className="text-[15px] text-[#4d625c]">Pour obtenir une copie complète de votre dossier ou le faire effacer, adressez-vous à votre encadrante.</p>
    </div>
  );
}
