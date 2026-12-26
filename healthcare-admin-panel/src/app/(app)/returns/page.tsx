import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { RETURN_STATUSES, returnReason, returnStatus } from "./labels";

export const metadata: Metadata = { title: "Returns" };

export default async function ReturnsPage({ searchParams }: PageProps<"/returns">) {
  const session = await requireSession();
  const query = listQuery(await searchParams, RETURN_STATUSES);
  const returns = await load(api.GET("/v1/admin/returns", { params: { query } }));
  if (!returns) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Returns</PageTitle>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by order number, business, email or phone" statuses={RETURN_STATUSES.map((value) => ({ value, label: returnStatus[value].label }))} />
      <ListExport list="returns" session={session} />
      <DataTable
        caption="Returns"
        rows={returns.data}
        rowKey={(row) => row.id}
        empty="No returns here."
        columns={[
          { header: "Order", cell: (row) => <Link href={`/returns/${row.id}`} className={textLink}>{row.order.number}</Link> },
          { header: "Buyer", cell: (row) => row.order.buyer },
          { header: "Reason", cell: (row) => returnReason[row.reason] },
          { header: "Units", align: "right", cell: (row) => row.units },
          { header: "Status", cell: (row) => <Badge tone={returnStatus[row.status].tone}>{returnStatus[row.status].label}</Badge> },
          { header: "Asked", cell: (row) => formatDate(row.createdAt) },
        ]}
      />
      <Pager meta={returns.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
