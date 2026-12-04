import Link from "next/link";
import { db } from "@/lib/db";
import { getAsso } from "@/lib/association";
import { isHelloAssoConfigured } from "@/lib/helloasso";
import { groupList } from "@/lib/gifts";
import { WEEKDAYS } from "@/lib/format";
import { BuyForm } from "./BuyForm";

export const metadata = { title: "Offrir un bon cadeau" };
export const dynamic = "force-dynamic";

export default async function GiftShop({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const [a, templates, groups] = await Promise.all([getAsso(), db.giftTemplate.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { price: "asc" }] }), db.group.findMany({ where: { active: true, season: { end: { gte: new Date() } } }, select: { id: true, name: true, weekday: true } })]);
  const where = (ids: string, mode: string) => { if (mode === "DEMANDE") return "date à convenir ensemble"; const l = groupList(ids); const gs = l.length ? groups.filter((g) => l.includes(g.id)) : groups; return gs.length <= 2 ? gs.map((g) => g.name).join(" ou ") : `au choix parmi ${gs.length} cours (${[...new Set(gs.map((g) => WEEKDAYS[g.weekday].toLowerCase()))].join(", ")})`; };
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl font-semibold">Offrir une séance de yoga</h1>
      <p className="mt-2 text-[#6b7570]">Un moment pour soi, au jour choisi par la personne gâtée : elle réserve sa séance en ligne avec le code du bon.</p>
      <div className="mt-8">{templates.length ? <BuyForm helloasso={await isHelloAssoConfigured()} initial={m} templates={templates.map((t) => ({ id: t.id, title: t.title, description: t.description, price: t.price, emoji: t.emoji, sessions: t.sessions, validityMonths: t.validityMonths, where: where(t.groupIds, t.mode) }))} /> : <p className="site-card p-6 text-[#6b7570]">Les bons cadeaux arrivent bientôt. Contactez-nous{a.email ? ` : ${a.email}` : ""}.</p>}</div>
      <p className="mt-8 text-center text-sm text-[#6b7570]">Vous avez reçu un bon ? <Link href="/bon" className="font-semibold text-[var(--site)] underline">Choisissez votre séance</Link></p>
    </main>
  );
}
