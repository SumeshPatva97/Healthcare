import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { batchState, formatDate, formatPaise } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { StockTabs } from "../tabs";

export const metadata: Metadata = { title: "Batches" };

export default async function BatchesPage({ searchParams }: PageProps<"/stock/batches">) {
  const session = await requireSession();
  const query = listQuery(await searchParams, ["ACTIVE", "BLOCKED", "RECALLED"]);
  const batches = await load(api.GET("/v1/admin/batches", { params: { query } }));
  if (!batches) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Batches</PageTitle>
      <StockTabs current="/stock/batches" recalls={session.permissions.includes("recalls:read")} />
      <ListFilters q={query.q} status={query.status} searchLabel="Search by batch number, SKU or product" statuses={[{ value: "ACTIVE", label: "Active" }, { value: "BLOCKED", label: "Blocked" }, { value: "RECALLED", label: "Recalled" }]} />
      <DataTable
        caption="Batches, earliest expiry first"
        rows={batches.data}
        rowKey={(row) => row.id}
        empty="No batches here yet."
        columns={[
          { header: "Batch", cell: (row) => <Link href={`/stock/batches/${row.id}`} className={`${textLink} font-mono`}>{row.batchNumber}</Link> },
          { header: "Product", cell: (row) => <>{row.variant.product}<span className="block text-sm text-muted">{row.variant.name}</span></> },
          { header: "Units", align: "right", cell: (row) => row.onHand },
          { header: "MRP", align: "right", cell: (row) => formatPaise(row.mrpPaise) },
          { header: "Sold until", cell: (row) => formatDate(row.sellUntil) },
          { header: "Expires", cell: (row) => formatDate(row.expiresOn) },
          { header: "State", cell: (row) => <Badge tone={batchState[row.sellable].tone}>{batchState[row.sellable].label}</Badge> },
        ]}
      />
      <Pager meta={batches.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
