import type { Metadata } from "next";
import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime } from "@/lib/labels";
import { StockTabs } from "../../tabs";

export const metadata: Metadata = { title: "Orders affected by a recall" };

export default async function RecalledOrdersPage({ params }: PageProps<"/stock/recalls/[id]">) {
  const { id } = await params;
  const orders = await load(api.GET("/v1/admin/recalls/{id}/orders", { params: { path: { id } } }));
  if (!orders) return <NoAccess />;
  const waiting = orders.data.filter(({ sent }) => !sent).length;
  return (
    <div className="space-y-6">
      <PageTitle>Orders affected by a recall</PageTitle>
      <StockTabs current="/stock/recalls" recalls />
      {waiting > 0 && <p className="font-semibold text-danger">{waiting === 1 ? "1 order has" : `${waiting} orders have`} not been sent yet. Open it and choose other batches.</p>}
      <DataTable
        caption="Orders with units of this batch"
        rows={orders.data}
        rowKey={(row) => `${row.id}-${row.sent}`}
        empty="No order holds units of this batch."
        columns={[
          { header: "Order", cell: (row) => <Link href={`/orders/${row.id}`} className={`${textLink} font-mono`}>{row.number}</Link> },
          { header: "State", cell: (row) => (row.sent ? "Sent" : "Not sent yet") },
          { header: "Units", align: "right", cell: (row) => row.quantity },
          { header: "Buyer", cell: (row) => row.buyer },
          { header: "Email", cell: (row) => <a href={`mailto:${row.email}`} className={textLink}>{row.email}</a> },
          { header: "Phone", cell: (row) => <a href={`tel:${row.phone}`} className={textLink}>{row.phone}</a> },
          { header: "Ordered", cell: (row) => formatDateTime(row.createdAt) },
        ]}
      />
    </div>
  );
}
