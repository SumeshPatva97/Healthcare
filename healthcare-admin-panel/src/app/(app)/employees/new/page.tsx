import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { roles, type RoleKey } from "@/lib/labels";
import { managerOptions } from "@/lib/managers";
import { requireSession } from "@/lib/session";
import { invite } from "../actions";

export const metadata: Metadata = { title: "Invite an employee" };

export default async function InvitePage() {
  const session = await requireSession();
  if (!session.permissions.includes("employees:create")) return <NoAccess />;
  const available: RoleKey[] = session.role === "superadmin" ? ["staff", "manager", "admin", "superadmin"] : ["staff", "manager"];
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle>Invite an employee</PageTitle>
      <Panel title="Details">
        <p className="text-muted">They receive a link that works for three days. Managers and Staff see nothing until a Superadmin chooses their modules.</p>
        <ActionForm action={invite} submitLabel="Send invitation">
          <FormField label="Name" name="name" required maxLength={120} />
          <FormField label="Email" name="email" type="email" required />
          <FormField label="Phone" name="phone" type="tel" />
          <FormSelect label="Role" name="role" required options={available.map((value) => ({ value, label: roles[value] }))} />
          <FormSelect label="Reports to" name="managerId" options={await managerOptions()} />
        </ActionForm>
      </Panel>
    </div>
  );
}
