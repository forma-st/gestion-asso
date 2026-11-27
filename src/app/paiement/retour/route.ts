import { redirect } from "next/navigation";
import { confirmCheckout } from "@/lib/helloasso";

/** Retour du payeur après HelloAsso : on vérifie le paiement auprès de l'API puis on affiche la confirmation. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const checkoutId = u.searchParams.get("checkoutIntentId");
  const code = u.searchParams.get("code");
  let ok = false;
  if (checkoutId && code === "succeeded") ok = (await confirmCheckout(checkoutId).catch(() => ({ ok: false }))).ok;
  redirect(ok ? "/adhesion/merci?paye=1" : `/adhesion/merci?paye=${code === "succeeded" ? "verif" : "0"}`);
}
