"use client";
import { useActionState, useState } from "react";
import { registerEvent } from "./actions";

export function EventForm({ eventId, price, full, volunteers, helloasso, known }: { eventId: string; price: number; full: boolean; volunteers: boolean; helloasso: boolean; known: boolean }) {
  const [state, run, pending] = useActionState(registerEvent.bind(null, eventId), null);
  const [vol, setVol] = useState(full);
  const [seats, setSeats] = useState(1);
  return (
    <form action={run} className="space-y-3">
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {volunteers && <div className="flex gap-2">{!full && <button type="button" onClick={() => setVol(false)} className={`rounded-full px-4 py-2 text-sm font-semibold ${!vol ? "bg-[var(--site)] text-[#fff]" : "bg-[#f6f4ef]"}`}>Je participe</button>}<button type="button" onClick={() => setVol(true)} className={`rounded-full px-4 py-2 text-sm font-semibold ${vol ? "bg-[var(--site)] text-[#fff]" : "bg-[#f6f4ef]"}`}>🙋 Je donne un coup de main</button></div>}
      {vol && <input type="hidden" name="volunteer" value="on" />}
      {!known && <div className="grid gap-3 sm:grid-cols-2"><label><span className="label">Nom et prénom *</span><input name="name" required className="input" /></label><label><span className="label">E-mail *</span><input name="email" type="email" required className="input" /></label><label><span className="label">Téléphone</span><input name="phone" type="tel" className="input" /></label></div>}
      {!vol && <label className="block max-w-[10rem]"><span className="label">Nombre de places</span><input name="seats" type="number" min={1} max={10} value={seats} onChange={(e) => setSeats(Number(e.target.value) || 1)} className="input" /></label>}
      <label className="block"><span className="label">{vol ? "Disponibilités, ce que vous aimeriez faire" : "Message (facultatif)"}</span><input name="note" className="input" /></label>
      {!vol && price > 0 && <div className="space-y-1 text-sm">{helloasso && <label className="flex items-center gap-2"><input type="radio" name="pay" value="HELLOASSO" defaultChecked /> Payer {(price * seats).toFixed(2).replace(".", ",")} € en ligne</label>}<label className="flex items-center gap-2"><input type="radio" name="pay" value="SUR_PLACE" defaultChecked={!helloasso} /> Payer sur place</label></div>}
      {state?.error && <p role="alert" className="text-sm text-[#b42318]">{state.error}</p>}
      <button className="site-btn" disabled={pending || (full && !vol)}>{pending ? "…" : full && !vol ? "Complet" : vol ? "Je me propose" : "Je m'inscris"}</button>
    </form>
  );
}
