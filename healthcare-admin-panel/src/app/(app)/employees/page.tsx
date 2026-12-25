import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { linkButton, ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { employeeStatus, formatDateTime, roles } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Employees" };

export default async function EmployeesPage({ searchParams }: PageProps<"/employees">) {
  const session = await requireSession();
  const query = listQuery(await searchParams, ["INVITED", "ACTIVE", "DISABLED"]);
  const result = await load(api.GET("/v1/admin/employees", { params: { query } }));
  if (!result) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle action={session.permissions.includes("employees:create") && <Link href="/employees/new" className={linkButton}>Invite an employee</Link>}>Employees</PageTitle>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by name or email" statuses={Object.entries(employeeStatus).map(([value, { label }]) => ({ value, label }))} />
      <DataTable
        caption="Employees"
        rows={result.data}
        rowKey={(row) => row.id}
        empty="No employees match."
        columns={[
          { header: "Name", cell: (row) => (row.status ? <Link href={`/employees/${row.id}`} className={textLink}>{row.name}</Link> : row.name) },
          { header: "Role", cell: (row) => roles[row.role] },
          { header: "Email", cell: (row) => row.email ?? <span className="text-muted">Hidden</span> },
          { header: "Status", cell: (row) => row.status && <Badge tone={employeeStatus[row.status].tone}>{employeeStatus[row.status].label}</Badge> },
          { header: "2FA", cell: (row) => (row.hasTwoFactor === null ? "" : row.hasTwoFactor ? "On" : "Off") },
          { header: "Last login", cell: (row) => (row.lastLoginAt ? formatDateTime(row.lastLoginAt) : <span className="text-muted">Never</span>) },
        ]}
      />
      <Pager meta={result.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
