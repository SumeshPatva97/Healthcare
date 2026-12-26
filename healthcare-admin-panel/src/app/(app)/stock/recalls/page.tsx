import type { Metadata } from "next";
import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { StockTabs } from "../tabs";

export const metadata: Metadata = { title: "Recalls" };

export default async function RecallsPage({ searchParams }: PageProps<"/stock/recalls">) {
  const { page } = listQuery(await searchParams, []);
  const recalls = await load(api.GET("/v1/admin/recalls", { params: { query: { page } } }));
  if (!recalls) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Recalls</PageTitle>
      <StockTabs current="/stock/recalls" recalls />
      <p className="text-muted">To recall a batch, open it and choose Recall. Open a recall to see who bought it.</p>
      <DataTable
        caption="Recalled batches"
        rows={recalls.data}
        rowKey={(row) => row.id}
        empty="No batch has been recalled."
        columns={[
          { header: "Batch", cell: (row) => <Link href={`/stock/batches/${row.batch.id}`} className={`${textLink} font-mono`}>{row.batch.batchNumber}</Link> },
          { header: "Orders", cell: (row) => <Link href={`/stock/recalls/${row.id}`} className={textLink}>Affected orders<span className="sr-only"> of batch {row.batch.batchNumber}</span></Link> },
          { header: "Product", cell: (row) => `${row.batch.variant.product}, ${row.batch.variant.name}` },
          { header: "Reason", cell: (row) => row.reason },
          { header: "By", cell: (row) => row.by },
          { header: "When", cell: (row) => formatDateTime(row.createdAt) },
          { header: "Units left here", align: "right", cell: (row) => row.batch.onHand },
        ]}
      />
      <Pager meta={recalls.meta} query={{}} />
    </div>
  );
}
