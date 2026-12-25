import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { businessStatus, formatDate, words } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";

export const metadata: Metadata = { title: "Business accounts" };

const STATUSES = ["SUBMITTED", "INFO_REQUESTED", "APPROVED", "REJECTED", "SUSPENDED"] as const;

export default async function OrganisationsPage({ searchParams }: PageProps<"/organisations">) {
  const query = listQuery(await searchParams, STATUSES);
  const result = await load(api.GET("/v1/admin/organisations", { params: { query } }));
  if (!result) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Business accounts</PageTitle>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by business name or GSTIN" statuses={STATUSES.map((value) => ({ value, label: businessStatus[value].label }))} />
      <DataTable
        caption="Business accounts"
        rows={result.data}
        rowKey={(row) => row.id}
        empty="No business accounts here yet."
        columns={[
          { header: "Business", cell: (row) => <Link href={`/organisations/${row.id}`} className={textLink}>{row.legalName}</Link> },
          { header: "GSTIN", cell: (row) => <span className="font-mono">{row.gstin}</span> },
          { header: "Type", cell: (row) => words(row.businessType) },
          { header: "Status", cell: (row) => <Badge tone={businessStatus[row.status].tone}>{businessStatus[row.status].label}</Badge> },
          { header: "Assigned to", cell: (row) => row.assignee?.name ?? <span className="text-muted">Nobody</span> },
          { header: "Applied", cell: (row) => formatDate(row.submittedAt) },
        ]}
      />
      <Pager meta={result.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
