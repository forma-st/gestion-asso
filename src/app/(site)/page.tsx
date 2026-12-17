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
      {/* En tête : le planning de la semaine, comme un tableau d'affichage de salle — c'est ce que le visiteur cherche. */}
      <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-12 px-4 pb-6 pt-14 sm:pt-20 lg:grid-cols-[1fr_minmax(0,1.05fr)] lg:gap-16">
        <div>
          <p className="text-[#5f6e65]">{a.name}{a.city ? `, ${a.city}` : ""}</p>
          <h1 className="mt-3 max-w-xl text-[2.6rem] font-semibold leading-[1.08] text-[#1c2a24] sm:text-[3.6rem]">{a.heroTitle}</h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-[#4a5850]">{a.heroText}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/essai" className="site-btn">Réserver un cours d&apos;essai</Link>
            <Link href="/adhesion" className="site-btn-ghost">{target?.preOpen && !target.openOnline ? "Me préinscrire" : "Adhérer en ligne"}</Link>
          </div>
        </div>
        {week.length > 0 && (
          <div>
            <h2 className="border-b-2 border-[#1c2a24] pb-2 text-xl font-semibold text-[#1c2a24]">Cette semaine</h2>
            <ul className="divide-y divide-[#dce3da]">
              {week.map((s) => { const g = groups.find((x) => x.id === s.groupId)!; const left = g.capacity != null ? g.capacity - g._count.enrollments : null; const off = s.status === "ANNULEE"; return (
                <li key={s.id} className={off ? "opacity-55" : ""}>
                  <Link href={off ? "#cours" : `/essai?s=${s.id}`} className="grid grid-cols-[4.2rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 hover:bg-[#e9ede6]/60 sm:grid-cols-[3.6rem_4.4rem_minmax(0,1fr)_auto]">
                    <span className="hidden text-sm text-[#5f6e65] first-letter:uppercase sm:block">{new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "Europe/Paris" }).format(s.start)}</span>
                    <span><span className="block font-display text-2xl font-semibold tabular-nums text-[#1c2a24]">{time(s.start)}</span><span className="block text-xs text-[#5f6e65] first-letter:uppercase sm:hidden">{new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "Europe/Paris" }).format(s.start)}</span></span>
                    <span className="min-w-0"><span className={`block font-semibold text-[#1c2a24] ${off ? "line-through" : ""}`}>{g.name}</span><span className="block truncate text-sm text-[#5f6e65]">{g.facility?.name}{g.level ? `, ${g.level.toLowerCase()}` : ""}</span></span>
                    <span className="text-sm" style={{ color: off ? "#8a3b62" : left != null && left <= 0 ? "#8a3b62" : "#4a5850" }}>{off ? "annulé" : left == null ? "" : left <= 0 ? "complet" : `${left} place${left > 1 ? "s" : ""}`}</span>
                  </Link>
                </li>); })}
            </ul>
            <p className="mt-3 text-sm text-[#5f6e65]">Premier cours offert, tapis prêtés. Choisissez une séance pour réserver votre essai.</p>
          </div>
        )}
      </section>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {a.heroImage && <div className="mx-auto max-w-6xl px-4 pt-8"><img src={a.heroImage} alt="" className="aspect-[21/8] w-full rounded-2xl object-cover" /></div>}

      {a.showPlanning && groups.length > 0 && (
        <section id="cours" className="mx-auto max-w-6xl px-4 pt-20">
          <h2 className="text-3xl font-semibold">Nos cours {target ? <span className="mt-1 block font-sans text-lg font-normal text-[#5f6e65]">Saison {target.label}</span> : null}</h2>
          <p className="mt-2 max-w-2xl text-[#5f6e65]">Le premier cours est offert : venez avec une tenue confortable, nous prêtons les tapis.</p>
          <div className="mt-8 grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
            {days.map((d) => (
              <div key={d} className="border-t-2 border-[#1c2a24] pt-3">
                <h3 className="text-xl font-semibold">{WEEKDAYS[d]}</h3>
                <ul className="mt-2 divide-y divide-[#dce3da]">
                  {groups.filter((g) => g.weekday === d).map((g) => { const full = g.capacity != null && g._count.enrollments >= g.capacity; return (
                    <li key={g.id} className="py-3">
                      <div className="flex items-baseline justify-between gap-3"><span className="flex items-center gap-2 font-semibold"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.name}</span><span className="text-sm tabular-nums text-[#4a5850]">{g.startTime}–{g.endTime}</span></div>
                      <div className="mt-0.5 text-sm text-[#5f6e65]">{[g.activity, g.level].filter(Boolean).join(", ")}{g.intervenant ? `, avec ${g.intervenant.name.split(" ")[0]}` : ""}{g.facility ? `. ${g.facility.name}${g.facility.city ? `, ${g.facility.city}` : ""}` : ""}</div>
                      {g.description && <p className="mt-1 text-sm text-[#4a5850]">{g.description}</p>}
                      {full && <p className="mt-1 text-sm text-[#8a3b62]">Complet : inscription en liste d&apos;attente</p>}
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
          <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {([["ADHESION", "Adhésion"], ["COTISATION", "Cours à l'année"], ["CARTE", "À la carte"], ["", "Autres"]] as const).map(([k, title]) => { const list = formulas.filter((f) => (k ? f.kind === k : !["ADHESION", "COTISATION", "CARTE"].includes(f.kind))); return list.length > 0 && (
              <div key={title}>
                <h3 className="border-b-2 border-[#1c2a24] pb-2 text-xl font-semibold">{title}</h3>
                <ul className="divide-y divide-[#dce3da]">{list.map((f) => (
                  <li key={f.id} className="flex items-baseline justify-between gap-6 py-3">
                    <div><div className="font-semibold">{f.label}{f.kind === "CARTE" && !/\d+\s*séance/i.test(f.label) ? ` (${f.sessions} séances)` : ""}</div>{f.description && <p className="text-sm text-[#5f6e65]">{f.description}</p>}{f.reduced && <p className="text-sm text-[#5f6e65]">Sur justificatif.</p>}</div>
                    <div className="shrink-0 font-display text-2xl font-semibold tabular-nums">{eur(f.price)}</div>
                  </li>))}</ul>
              </div>); })}
          </div>
          <p className="mt-6 max-w-3xl text-sm text-[#5f6e65]">Paiement en ligne, par chèque (en 1 à 3 fois), espèces, Chèques-Vacances ou Coupon Sport ANCV. Pass&apos;Sport accepté. Remise famille de {a.familyDiscount} % dès le 2e membre du foyer.</p>
        </section>
      )}

      <section id="agenda" className="mx-auto grid max-w-6xl gap-10 px-4 pt-20 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold">Agenda</h2>
          <div className="mt-6 space-y-3">
            {events.map((e) => (
              <Link key={e.id} href={`/evenements/${e.id}`} className="site-card flex items-center gap-4 p-4 transition hover:-translate-y-0.5">
                <div className="w-16 rounded-2xl py-2 text-center text-[#fff]" style={{ background: "var(--site)" }}><div className="text-xl font-semibold">{new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris" }).format(e.start)}</div><div className="text-xs uppercase">{new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Europe/Paris" }).format(e.start)}</div></div>
                <div className="min-w-0"><b>{e.title}</b><div className="text-sm capitalize text-[#5d6862]">{longDate(e.start)}, {time(e.start)}{e.location ? `, ${e.location}` : ""}</div></div>
              </Link>
            ))}
            {!events.length && <p className="text-[#5d6862]">Pas d&apos;événement prévu pour le moment.</p>}
          </div>
          {a.agendaPublic && <p className="mt-4 text-sm text-[#5d6862]"><a href={`${baseUrl().replace(/^https?:/, "webcal:")}/api/agenda/public.ics`} className="underline">Ajouter les cours et événements à mon agenda</a> (téléphone, Google Agenda, Outlook : mis à jour automatiquement).</p>}
        </div>
        <div>
          <h2 className="text-3xl font-semibold">Actualités</h2>
          <div className="mt-6 space-y-4">
            {news.map((n) => <article key={n.id} className="site-card overflow-hidden">{/* eslint-disable-next-line @next/next/no-img-element */}{n.imageUrl && <img src={n.imageUrl} alt="" className="h-40 w-full object-cover" />}<div className="p-5"><div className="text-xs text-[#5d6862]">{longDate(n.date)}</div><h3 className="mt-1 font-semibold">{n.title}</h3><p className="mt-1 whitespace-pre-line text-sm text-[#4b5550]">{n.body}</p></div></article>)}
            {!news.length && <p className="text-[#5d6862]">Bientôt des nouvelles !</p>}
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
