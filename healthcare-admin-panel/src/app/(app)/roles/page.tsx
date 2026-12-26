import type { Metadata } from "next";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { ActionForm } from "@/components/ui/action-form";
import { PermissionMatrix } from "@/components/permission-matrix";
import { api, load } from "@/lib/api/server";
import { requireSession } from "@/lib/session";
import { savePermissions, setTwoFactorPolicy } from "./actions";

export const metadata: Metadata = { title: "Permissions" };

const scopes = { ALL: "Sees every record", TEAM: "Sees their team's and unassigned records", OWN: "Sees only records assigned to them" };

export default async function RolesPage() {
  const session = await requireSession();
  const matrix = await load(api.GET("/v1/admin/roles"));
  if (!matrix) return <NoAccess />;
  const editable = session.permissions.includes("roles:update");
  return (
    <div className="space-y-6">
      <PageTitle>Permissions</PageTitle>
      <p className="max-w-3xl text-muted">
        Changes apply at once to everyone with the role. The Superadmin can always do everything, so the business can never be locked out.
        {!editable && " Only a Superadmin can change this page."}
      </p>
      {matrix.roles.filter((role) => role.editable).map((role) => (
        <Panel key={role.id} title={role.name}>
          <p className="text-muted">
            {scopes[role.scope]}. {role.needsModules ? "Permissions count only for modules given to the employee." : "Can open every module."}
          </p>
          <PermissionMatrix role={role} modules={matrix.modules} action={editable ? savePermissions : undefined} />
          <div className="border-t border-line pt-4">
            <p className="mb-3">
              Two-factor login: <strong>{role.requiresTwoFactor ? "required" : "optional"}</strong>
            </p>
            {session.permissions.includes("two_factor:update") && (
              <ActionForm action={setTwoFactorPolicy} submitLabel={role.requiresTwoFactor ? "Make it optional" : "Make it required"} variant="secondary">
                <input type="hidden" name="role" value={role.id} />
                <input type="hidden" name="required" value={String(!role.requiresTwoFactor)} />
              </ActionForm>
            )}
          </div>
        </Panel>
      ))}
    </div>
  );
}
