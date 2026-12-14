import Link from "next/link";
import { baseUrl } from "@/lib/urls";
import { db } from "@/lib/db";
import { currentSeason, getAsso } from "@/lib/association";
import { eur, longDate, time, WEEKDAYS } from "@/lib/format";

export const revalidate = 300;

export default async function Home() {
  const [a, season] = await Promise.all([getAsso(), currentSeason()]);
  const target = (await db.season.findFirst({ where: { OR: [{ openOnline: true }, { preOpen: true }], end: { gte: new Date() } }, orderBy: { start: "desc" } })) ?? season;
  const [groups, formulas, events, news, docs] = await Promise.all([
    db.group.findMany({ where: { seasonId: target?.id, active: true, publicVisible: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], include: { facility: true, intervenant: { select: { name: true } }, _count: { select: { enrollments: { where: { status: "ACTIF" } } } } } }),
    db.formula.findMany({ where: { seasonId: target?.id, active: true, publicVisible: true }, orderBy: { position: "asc" } }),
    db.event.findMany({ where: { publicVisible: true, end: { gte: new Date() } }, orderBy: { start: "asc" }, take: 4 }),
    db.news.findMany({ where: { published: true }, orderBy: { date: "desc" }, take: 3 }),
    db.document.findMany({ where: { visibility: "PUBLIC" }, orderBy: { date: "desc" }, take: 6 }),
  ]);
  const days = [...new Set(groups.map((g) => g.weekday))];
  // la semaine à venir : ce qu'un visiteur veut savoir en premier (quel cours, quand, reste-t-il de la place)
  const week = await db.session.findMany({ where: { groupId: { in: groups.map((g) => g.id) }, start: { gte: new Date(), lte: new Date(Date.now() + 7 * 864e5) } }, orderBy: { start: "asc" }, take: 6 });
  return (
    <main>
      <section className="relative overflow-hidden text-[#fff]" style={{ background: a.heroImage ? `linear-gradient(90deg, color-mix(in srgb, var(--site) 92%, #000), color-mix(in srgb, var(--site) 55%, transparent)), url(${a.heroImage}) center/cover` : "var(--site)" }}>
        <div className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 py-16 sm:py-20 lg:grid-cols-[1.1fr_minmax(0,1fr)]">
          <div>
            <p className="text-base font-medium opacity-85">{a.name}{a.city ? `, ${a.city}` : ""}</p>
            <h1 className="mt-3 max-w-2xl text-4xl font-semibold leading-[1.05] sm:text-6xl">{a.heroTitle}</h1>
            <p className="mt-5 max-w-xl text-lg opacity-90">{a.heroText}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/adhesion" className="site-btn" style={{ background: "#fff", color: "var(--site)" }}>{target?.preOpen && !target.openOnline ? "Me préinscrire" : "Adhérer en ligne"}</Link>
              <Link href="#cours" className="inline-flex items-center rounded-full border border-[rgba(255,255,255,.55)] px-5 py-3 font-semibold hover:bg-[rgba(255,255,255,.1)]">Essayer un cours</Link>
            </div>
          </div>
          {week.length > 0 && (
            <div className="rounded-2xl bg-[#fff] p-5 text-[#1f2a2a] shadow-[0_24px_60px_-30px_rgba(0,0,0,.55)]">
              <h2 className="text-lg font-semibold">Cette semaine</h2>
              <ul className="mt-3 divide-y divide-[#ece8df]">
                {week.map((s) => { const g = groups.find((x) => x.id === s.groupId)!; const left = g.capacity != null ? g.capacity - g._count.enrollments : null; const off = s.status === "ANNULEE"; return (
                  <li key={s.id} className={`flex items-center gap-4 py-3 ${off ? "opacity-55" : ""}`}>
                    <div className="w-16 shrink-0 text-right"><div className="text-xs first-letter:uppercase text-[#6b7570]">{new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "Europe/Paris" }).format(s.start)}</div><div className="text-xl font-semibold tabular-nums">{time(s.start)}</div></div>
                    <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: g.color }} />
                    <div className="min-w-0 flex-1"><div className={`font-semibold ${off ? "line-through" : ""}`}>{g.name}</div><div className="truncate text-sm text-[#6b7570]">{g.facility?.name}{g.level ? `, ${g.level.toLowerCase()}` : ""}</div></div>
                    <span className="shrink-0 text-sm font-medium" style={{ color: off ? "#8a3b62" : left === 0 ? "#8a5f22" : "var(--site)" }}>{off ? "annulé" : left == null ? "" : left <= 0 ? "complet" : `${left} place${left > 1 ? "s" : ""}`}</span>
                  </li>); })}
              </ul>
              <p className="mt-3 text-sm text-[#6b7570]">Premier cours d&apos;essai offert, tapis prêtés.</p>
            </div>
          )}
        </div>
      </section>

      {a.showPlanning && groups.length > 0 && (
        <section id="cours" className="mx-auto max-w-6xl px-4 pt-20">
          <h2 className="text-3xl font-semibold">Nos cours {target ? <span className="mt-1 block text-lg font-normal text-[#6b7570]">Saison {target.label}</span> : null}</h2>
          <p className="mt-2 text-[#6b7570]">Un cours d&apos;essai est offert : venez avec une tenue confortable, nous prêtons les tapis.</p>
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {days.map((d) => (
              <div key={d} className="site-card p-6">
                <h3 className="text-xl font-semibold" style={{ color: "var(--site)" }}>{WEEKDAYS[d]}</h3>
                <ul className="mt-4 space-y-4">
                  {groups.filter((g) => g.weekday === d).map((g) => { const full = g.capacity != null && g._count.enrollments >= g.capacity; return (
                    <li key={g.id} className="border-l-4 pl-3" style={{ borderColor: g.color }}>
                      <div className="flex items-baseline justify-between gap-2"><b>{g.name}</b><span className="text-sm tabular-nums text-[#6b7570]">{g.startTime} – {g.endTime}</span></div>
                      <div className="text-sm text-[#6b7570]">{[g.activity, g.level].filter(Boolean).join(", ")}{g.intervenant ? `, avec ${g.intervenant.name.split(" ")[0]}` : ""}</div>
                      {g.facility && <div className="text-xs text-[#6b7570]">{g.facility.name}{g.facility.city ? `, ${g.facility.city}` : ""}</div>}
                      {g.description && <p className="mt-1 text-sm text-[#4b5550]">{g.description}</p>}
                      {full && <span className="mt-1 inline-block rounded-full bg-[#fdecea] px-2 py-0.5 text-xs text-[#b42318]">complet, liste d&apos;attente</span>}
                    </li>); })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {a.showPrices && formulas.length > 0 && (
        <section id="tarifs" className="mx-auto max-w-6xl px-4 pt-20">
          <h2 className="text-3xl font-semibold">Tarifs</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {formulas.map((f) => (
              <div key={f.id} className="site-card flex flex-col p-6">
                <div className="text-sm text-[#6b7570]">{f.kind === "ADHESION" ? "Adhésion annuelle" : f.kind === "CARTE" ? "Carte" : "Cotisation"}{f.reduced ? ", tarif réduit" : ""}</div>
                <div className="mt-1 font-semibold">{f.label}</div>
                <div className="mt-3 text-3xl font-semibold" style={{ color: "var(--site)" }}>{eur(f.price)}</div>
                {f.description && <p className="mt-2 flex-1 text-sm text-[#6b7570]">{f.description}</p>}
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-[#6b7570]">Paiement en ligne, par chèque (en 1 à 3 fois), espèces, Chèques-Vacances / Coupon Sport ANCV. Pass&apos;Sport accepté. Remise famille de {a.familyDiscount} % dès le 2e membre du foyer.</p>
        </section>
      )}

      <section id="agenda" className="mx-auto grid max-w-6xl gap-10 px-4 pt-20 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold">Agenda</h2>
          <div className="mt-6 space-y-3">
            {events.map((e) => (
              <Link key={e.id} href={`/evenements/${e.id}`} className="site-card flex items-center gap-4 p-4 transition hover:-translate-y-0.5">
                <div className="w-16 rounded-2xl py-2 text-center text-[#fff]" style={{ background: "var(--site)" }}><div className="text-xl font-semibold">{new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris" }).format(e.start)}</div><div className="text-xs uppercase">{new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Europe/Paris" }).format(e.start)}</div></div>
                <div className="min-w-0"><b>{e.title}</b><div className="text-sm capitalize text-[#6b7570]">{longDate(e.start)}, {time(e.start)}{e.location ? `, ${e.location}` : ""}</div></div>
              </Link>
            ))}
            {!events.length && <p className="text-[#6b7570]">Pas d&apos;événement prévu pour le moment.</p>}
          </div>
          {a.agendaPublic && <p className="mt-4 text-sm text-[#6b7570]"><a href={`${baseUrl().replace(/^https?:/, "webcal:")}/api/agenda/public.ics`} className="underline">Ajouter les cours et événements à mon agenda</a> (téléphone, Google Agenda, Outlook : mis à jour automatiquement).</p>}
        </div>
        <div>
          <h2 className="text-3xl font-semibold">Actualités</h2>
          <div className="mt-6 space-y-4">
            {news.map((n) => <article key={n.id} className="site-card overflow-hidden">{/* eslint-disable-next-line @next/next/no-img-element */}{n.imageUrl && <img src={n.imageUrl} alt="" className="h-40 w-full object-cover" />}<div className="p-5"><div className="text-xs text-[#6b7570]">{longDate(n.date)}</div><h3 className="mt-1 font-semibold">{n.title}</h3><p className="mt-1 whitespace-pre-line text-sm text-[#4b5550]">{n.body}</p></div></article>)}
            {!news.length && <p className="text-[#6b7570]">Bientôt des nouvelles !</p>}
          </div>
        </div>
      </section>

      {docs.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-20">
          <h2 className="text-2xl font-semibold">Documents</h2>
          <ul className="mt-4 flex flex-wrap gap-3">{docs.map((d) => <li key={d.id}><a href={d.fileUrl ?? "#"} target="_blank" className="site-btn-ghost text-sm">{d.title}</a></li>)}</ul>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pt-20">
        <div className="site-card flex flex-wrap items-center gap-6 p-8" style={{ background: "color-mix(in srgb, var(--accent) 18%, #fff)" }}>
          <div className="flex-1"><h2 className="text-2xl font-semibold">Envie de nous rejoindre ?</h2><p className="mt-1 text-[#4b5550]">L&apos;adhésion se fait en ligne en 3 minutes. Vous pouvez aussi venir faire un cours d&apos;essai.</p></div>
          <Link href="/adhesion" className="site-btn">Adhérer en ligne</Link>
        </div>
      </section>
    </main>
  );
}
