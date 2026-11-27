import { requireStaff } from "@/lib/auth";
import { Pointage } from "./Pointage";

export const metadata = { title: "Pointage" };

export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireStaff();
  const { s } = await searchParams;
  return <main className="min-h-screen bg-[color:var(--background,#fff)]"><Pointage initial={s} /></main>;
}
