import { db } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { ActivateForm } from "./Form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activer mon compte", robots: { index: false } };

export default async function Activate({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const u = token.length >= 20 ? await db.user.findFirst({ where: { inviteToken: token, inviteExpires: { gt: new Date() }, active: true }, select: { name: true, email: true } }) : null;
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm space-y-4 p-6">
        <Logo className="h-11" />
        {u ? <><div><h1 className="text-lg font-semibold">Bienvenue {u.name.split(" ")[0]} !</h1><p className="text-sm text-slate-500">Choisissez votre mot de passe pour {u.email}.</p></div><ActivateForm token={token} /></>
          : <p className="text-sm text-slate-600">Ce lien d&apos;activation n&apos;est plus valide. Demandez-en un nouveau à l&apos;association.</p>}
      </div>
    </div>
  );
}
