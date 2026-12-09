import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { eur, longDate, time } from "@/lib/format";
import { isHelloAssoConfigured } from "@/lib/helloasso";
import { EventForm } from "./EventForm";

export const dynamic = "force-dynamic";

export default async function PublicEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; paiement?: string }> }) {
  const { id } = await params;
  const { ok, paiement } = await searchParams;
  const [e, u] = await Promise.all([db.event.findUnique({ where: { id }, include: { registrations: { select: { seats: true, volunteer: true } } } }), currentUser()]);
  if (!e || (!e.publicVisible && !u)) notFound();
  const taken = e.registrations.filter((r) => !r.volunteer).reduce((a, r) => a + r.seats, 0);
  const vols = e.registrations.filter((r) => r.volunteer).length;
  const left = e.capacity != null ? Math.max(0, e.capacity - taken) : null;
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <Link href="/#agenda" className="text-sm text-[#6b7570]">← Agenda</Link>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {e.imageUrl && <img src={e.imageUrl} alt="" className="mt-4 h-64 w-full rounded-3xl object-cover" />}
      <h1 className="mt-4 text-4xl font-semibold">{e.title}</h1>
      <p className="mt-2 text-lg capitalize text-[#6b7570]">{longDate(e.start)} · {time(e.start)} – {time(e.end)}{e.location ? ` · ${e.location}` : ""}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm"><span className="rounded-full bg-[#f6f4ef] px-3 py-1">{e.price > 0 ? `${eur(e.price)} / personne` : "Gratuit"}</span>{left != null && <span className="rounded-full bg-[#f6f4ef] px-3 py-1">{left} place(s) restante(s)</span>}{e.volunteersNeeded > 0 && <span className="rounded-full bg-[#fff4e0] px-3 py-1">🙋 {vols} / {e.volunteersNeeded} bénévoles</span>}</div>
      {e.description && <p className="mt-6 whitespace-pre-line leading-relaxed text-[#36403c]">{e.description}</p>}
      {paiement && <p role="status" className={`mt-6 rounded-2xl px-4 py-3 ${paiement === "annule" ? "bg-[#f8ece4] text-[#8a4b22]" : "bg-[#e7f4ee] text-[#1e6b4b]"}`}>{paiement === "ok" ? "✓ Paiement reçu, votre inscription est confirmée. Un e-mail de confirmation suit." : paiement === "verif" ? "Paiement en cours de vérification : vous recevrez la confirmation par e-mail dans quelques minutes." : "Le paiement n'a pas abouti. Vous pouvez réessayer ci-dessous ou nous contacter."}</p>}
      {ok && <p className="mt-6 rounded-2xl bg-[#e7f4ee] px-4 py-3 text-[#1e6b4b]">✓ {ok === "benevole" ? "Merci pour votre aide ! Nous revenons vers vous pour l'organisation." : "Inscription enregistrée, à bientôt !"}</p>}
      {e.openRegistration && e.end > new Date() && !ok && <div className="site-card mt-8 p-6"><EventForm eventId={e.id} price={e.price} full={left === 0} volunteers={e.volunteersNeeded > 0} helloasso={await isHelloAssoConfigured()} known={!!u?.memberId} /></div>}
    </main>
  );
}
