import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { linkButton, NoAccess, Pager, PageTitle, Panel, SearchBox, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { StockTabs } from "./tabs";

export const metadata: Metadata = { title: "Stock" };

export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const session = await requireSession();
  const { page, q } = listQuery(await searchParams, []);
  const [stock, alerts] = await Promise.all([load(api.GET("/v1/admin/stock", { params: { query: { page, q } } })), load(api.GET("/v1/admin/stock/alerts"))]);
  if (!stock || !alerts) return <NoAccess />;
  const { check } = alerts;
  return (
    <div className="space-y-6">
      <PageTitle action={session.permissions.includes("stock:create") && <Link href="/stock/receive" className={linkButton}>Receive a batch</Link>}>Stock</PageTitle>
      <StockTabs current="/stock" recalls={session.permissions.includes("recalls:read")} />
      <Panel title="Needs attention">
        {check?.differences ? <p className="font-semibold text-danger">The last stock check found {check.differences} batches whose quantity does not match its history. Tell your developer.</p> : null}
        {alerts.low.length === 0 && alerts.nearExpiry.length === 0 && <p className="text-muted">Nothing right now.</p>}
        <div className="grid gap-6 md:grid-cols-2">
          {alerts.low.length > 0 && (
            <div>
              <h3 className="mb-2 font-bold">Running low</h3>
              <ul className="space-y-1">{alerts.low.map((row) => <li key={row.variant.id}>{row.variant.product}, {row.variant.name}: <strong>{row.sellable} left</strong></li>)}</ul>
            </div>
          )}
          {alerts.nearExpiry.length > 0 && (
            <div>
              <h3 className="mb-2 font-bold">Close to expiry or expired</h3>
              <ul className="space-y-1">{alerts.nearExpiry.map((row) => <li key={row.id}><Link href={`/stock/batches/${row.id}`} className={textLink}>{row.variant.product}, batch {row.batchNumber}</Link>: {row.onHand} units, {formatDate(row.expiresOn)}</li>)}</ul>
            </div>
          )}
        </div>
        <p className="text-sm text-muted">{check ? `Quantities last checked ${formatDateTime(check.finishedAt)}.` : "Quantities have not been checked yet. The worker checks them once a day."}</p>
      </Panel>
      <SearchBox q={q} label="Search by product or SKU" />
      <ListExport list="stock" session={session} />
      <DataTable
        caption="Stock by variant"
        rows={stock.data}
        rowKey={(row) => row.variant.id}
        empty="No products here yet."
        columns={[
          { header: "Product", cell: (row) => <>{row.variant.product}<span className="block text-sm text-muted">{row.variant.name}, <span className="font-mono">{row.variant.sku}</span></span></> },
          { header: "In the warehouse", align: "right", cell: (row) => row.onHand },
          { header: "Held for customers", align: "right", cell: (row) => row.reserved },
          { header: "Can be sold", align: "right", cell: (row) => row.sellable },
          { header: "Next expiry", cell: (row) => (row.nextExpiry ? formatDate(row.nextExpiry) : "") },
          { header: "State", cell: (row) => (row.sellable === 0 ? <Badge tone="danger">None to sell</Badge> : row.low ? <Badge tone="warning">Low</Badge> : <Badge tone="success">Fine</Badge>) },
        ]}
      />
      <Pager meta={stock.meta} query={{ q }} />
    </div>
  );
}
