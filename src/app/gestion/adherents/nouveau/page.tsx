import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Back, Card, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { MemberFields } from "@/components/MemberFields";
import { saveMember } from "../actions";

export const metadata = { title: "Nouvel adhérent" };

export default async function NewMember() {
  await requireAdmin();
  const hh = await db.member.findMany({ where: { archived: false }, orderBy: [{ lastName: "asc" }], select: { id: true, firstName: true, lastName: true }, take: 1000 });
  return (
    <div className="max-w-3xl">
      <Back href="/gestion/adherents">Adhérents</Back>
      <PageHeader title="Nouvel adhérent" subtitle="Créez la fiche, puis l'adhésion de la saison depuis la fiche." />
      <Card>
        <ActionForm action={saveMember.bind(null, null)} submit="Créer la fiche">
          <MemberFields households={hh.map((m) => ({ id: m.id, name: `${m.lastName} ${m.firstName}` }))} />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="rgpd" defaultChecked className="mt-1" /> L&apos;adhérent a accepté le traitement de ses données (bulletin signé).</label>
          <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" name="force" /> créer quand même si un homonyme existe</label>
        </ActionForm>
      </Card>
    </div>
  );
}
