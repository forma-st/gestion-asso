import { NextResponse } from "next/server";
import { runDaily } from "@/lib/daily";
import { purgeSecurityData, safeEqual } from "@/lib/security";

export const maxDuration = 300;

/** Tâches quotidiennes (Vercel Cron, voir vercel.json). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new NextResponse("Non autorisé", { status: 401 });
  if (!secret && process.env.NODE_ENV === "production") return new NextResponse("Définissez CRON_SECRET", { status: 500 });
  const r = await runDaily();
  await purgeSecurityData();
  return NextResponse.json(r);
}
