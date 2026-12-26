import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { Details, NoAccess, PageTitle, Panel, Reveal } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { employeeStatus, formatDateTime, roles } from "@/lib/labels";
import { managerOptions } from "@/lib/managers";
import { requireSession } from "@/lib/session";
import { changeModules, changeRole, disable, enable, resendInvite, resetTwoFactor, updateDetails } from "../actions";

export const metadata: Metadata = { title: "Employee" };

export default async function EmployeePage({ params }: PageProps<"/employees/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const employee = await load(api.GET("/v1/admin/employees/{id}", { params: { path: { id } } }));
  if (!employee || !employee.status) return <NoAccess />;

  const can = (permission: string) => session.permissions.includes(permission);
  const manageable = employee.id !== session.id && (session.role === "superadmin" || employee.role === "manager" || employee.role === "staff");
  const matrix = manageable && can("roles:update") ? await load(api.GET("/v1/admin/roles")) : null;
  const needsModules = matrix?.roles.find((role) => role.id === employee.role)?.needsModules;
  const status = employeeStatus[employee.status];
  const hiddenId = <input type="hidden" name="id" value={employee.id} />;

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle action={<Badge tone={status.tone}>{status.label}</Badge>}>{employee.name}</PageTitle>
      <Panel title="Account">
        <Details
          items={[
            ["Email", employee.email],
            ["Role", roles[employee.role]],
            ["Two-factor login", employee.hasTwoFactor ? "On" : "Off"],
            ["Last login", employee.lastLoginAt ? formatDateTime(employee.lastLoginAt) : "Never"],
          ]}
        />
        {employee.id === session.id && <p className="text-muted">This is you. Another Superadmin has to change your access.</p>}
      </Panel>

      {manageable && can("employees:update") && (
        <Panel title="Details">
          <ActionForm action={updateDetails} submitLabel="Save details">
            {hiddenId}
            <FormField label="Name" name="name" defaultValue={employee.name} required maxLength={120} />
            <FormField label="Phone" name="phone" type="tel" defaultValue={employee.phone ?? ""} />
            <FormSelect label="Reports to" name="managerId" defaultValue={employee.manager?.id ?? ""} options={await managerOptions(employee)} />
          </ActionForm>
        </Panel>
      )}

      {matrix && needsModules && (
        <Panel title="Modules">
          <p className="text-muted">{employee.name} can open only the modules ticked here. What they can do in each one depends on their role.</p>
          <ActionForm action={changeModules} submitLabel="Save modules" keepValues>
            {hiddenId}
            <CheckboxGroup key={employee.modules.join()} legend="Modules" name="modules" selected={employee.modules} options={matrix.modules.map(({ key, label }) => ({ value: key, label }))} />
          </ActionForm>
        </Panel>
      )}

      {matrix && (
        <Panel title="Role">
          <ActionForm action={changeRole} submitLabel="Change role">
            {hiddenId}
            <FormSelect label="Role" name="role" required defaultValue={employee.role} options={matrix.roles.map((role) => ({ value: role.id, label: role.name }))} />
          </ActionForm>
        </Panel>
      )}

      {manageable && employee.status === "INVITED" && can("employees:create") && (
        <Panel title="Invitation">
          <ActionForm action={resendInvite} submitLabel="Send a new invitation" variant="secondary">{hiddenId}</ActionForm>
        </Panel>
      )}

      {manageable && employee.hasTwoFactor && can("two_factor:update") && (
        <Panel title="Lost phone">
          <p className="text-muted">First make sure it is really them, for example on a video call. They will set up two-factor login again when they next log in.</p>
          <ActionForm action={resetTwoFactor} submitLabel="Remove two-factor login" variant="danger">
            {hiddenId}
            <FormTextArea label="Reason, and how you checked" name="reason" required maxLength={500} />
          </ActionForm>
        </Panel>
      )}

      {manageable && can("employees:delete") && (
        <Panel title={employee.status === "DISABLED" ? "Enable account" : "Disable account"}>
          {employee.status === "DISABLED" ? (
            <ActionForm action={enable} submitLabel="Enable account" variant="secondary">{hiddenId}</ActionForm>
          ) : (
            <>
              <p className="text-muted">They are logged out everywhere at once. Their past work stays.</p>
              <Reveal title={`Disable the account of ${employee.name}`}><ActionForm action={disable} submitLabel="Disable account" variant="danger">{hiddenId}</ActionForm></Reveal>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
