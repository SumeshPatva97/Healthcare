import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { customerStatus } from "./labels";

export const metadata: Metadata = { title: "Customers" };

const STATUSES = ["ACTIVE", "DISABLED"] as const;

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const [session, raw] = [await requireSession(), await searchParams];
  const query = { ...listQuery(raw, STATUSES), kind: choice(raw, "kind", ["business", "retail"] as const) };
  const customers = await load(api.GET("/v1/admin/customers", { params: { query } }));
  if (!customers) return <NoAccess />;
  const { q, status, kind } = query;
  return (
    <div className="space-y-6">
      <PageTitle>Customers</PageTitle>
      <p className="text-muted">People with an account. Someone who ordered as a guest is not listed here.</p>
      <ListFilters
        q={q}
        status={status}
        searchLabel="Search by name, email or phone"
        statuses={STATUSES.map((value) => ({ value, label: customerStatus[value].label }))}
        more={[{ name: "kind", label: "Buys as", value: kind, options: [{ value: "business", label: "Business" }, { value: "retail", label: "Retail" }] }]}
      />
      <ListExport list="customers" session={session} />
      <DataTable
        caption="Customers"
        rows={customers.data}
        rowKey={(row) => row.id}
        empty="No customers found."
        columns={[
          { header: "Name", cell: (row) => <Link href={`/customers/${row.id}`} className={textLink}>{row.name}</Link> },
          { header: "Contact", cell: (row) => <>{row.email}{row.phone && <span className="block text-sm text-muted">{row.phone}</span>}</> },
          { header: "Business", cell: (row) => row.business ?? <span className="text-muted">None</span> },
          { header: "Status", cell: (row) => <Badge tone={customerStatus[row.status].tone}>{customerStatus[row.status].label}</Badge> },
          ...(session.permissions.includes("orders:read") ? [{ header: "Orders", align: "right" as const, cell: (row: (typeof customers.data)[number]) => row.orderCount }] : []),
          { header: "Joined", cell: (row) => formatDate(row.createdAt) },
        ]}
      />
      <Pager meta={customers.meta} query={{ q, status, kind }} />
    </div>
  );
}
