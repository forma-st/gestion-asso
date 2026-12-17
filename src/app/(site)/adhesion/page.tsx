import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { WEEKDAYS } from "@/lib/format";
import { isHelloAssoConfigured } from "@/lib/helloasso";
import { JoinForm } from "./JoinForm";

export const metadata = { title: "Adhésion en ligne" };
export const dynamic = "force-dynamic";

export default async function Join({ searchParams }: { searchParams: Promise<{ origine?: string }> }) {
  const { origine } = await searchParams;
  const a = await getAsso();
  const season = await db.season.findFirst({ where: { OR: [{ openOnline: true }, { preOpen: true }], end: { gte: new Date() } }, orderBy: { start: "desc" } });
  if (!season) return <main className="mx-auto max-w-2xl px-4 py-20 text-center"><h1 className="text-3xl font-semibold">Adhésions fermées</h1><p className="mt-3 text-[#5d6862]">Les inscriptions en ligne ne sont pas ouvertes pour le moment. Contactez-nous{a.email ? ` : ${a.email}` : ""}.</p></main>;
  const [formulas, groups] = await Promise.all([
    db.formula.findMany({ where: { seasonId: season.id, active: true, publicVisible: true }, orderBy: { position: "asc" } }),
    db.group.findMany({ where: { seasonId: season.id, active: true, publicVisible: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], include: { _count: { select: { enrollments: { where: { status: "ACTIF" } } } } } }),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl font-semibold">Adhésion {season.label}</h1>
      <p className="mt-2 text-[#5d6862]">{a.name} : 3 minutes, et c&apos;est fait. Déjà adhérent(e) l&apos;an dernier ? Utilisez le lien de réinscription reçu par e-mail, ou remplissez ce formulaire avec la même adresse e-mail.</p>
      <p className="mt-3 text-[#4a5850]">Pas encore sûr(e) ? <a href={`/essai${origine === "forum" ? "?origine=forum" : ""}`} className="font-semibold underline">Réservez d&apos;abord un cours d&apos;essai</a>, il est offert.</p>
      <div className="mt-8"><JoinForm origin={origine === "forum" ? "forum" : ""} seasonId={season.id} helloasso={await isHelloAssoConfigured()} charter={a.memberCharter} healthRule={a.healthRule} passSport={a.passSport}
        formulas={formulas.map((f) => ({ id: f.id, label: f.label, description: f.description, price: f.price, kind: f.kind, reduced: f.reduced }))}
        groups={groups.map((g) => ({ id: g.id, name: g.name, when: `${WEEKDAYS[g.weekday]} ${g.startTime}-${g.endTime}`, full: g.capacity != null && g._count.enrollments >= g.capacity, level: g.level }))} /></div>
    </main>
  );
}
