import { confirmCheckout } from "@/lib/helloasso";

/**
 * Notifications HelloAsso (URL à déclarer dans le back-office HelloAsso › Mon compte › Intégrations et API).
 * Les notifications ne sont pas signées : on se contente d'y lire l'identifiant et on revérifie tout via l'API.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { eventType?: string; data?: { checkoutIntentId?: number; id?: number }; metadata?: unknown } | null;
  const id = body?.data?.checkoutIntentId;
  if (id) await confirmCheckout(String(id)).catch((e) => console.error("HelloAsso webhook", e));
  return Response.json({ ok: true });
}
