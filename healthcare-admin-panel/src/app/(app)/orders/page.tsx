import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { PaymentBadge } from "@/components/payment-badge";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime, formatPaise, orderStatus, paymentMethod } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Orders" };

const STATUSES = ["PENDING", "CONFIRMED", "DISPATCHED", "DELIVERED", "UNDELIVERED", "CANCELLED", "EXPIRED"] as const;
const METHODS = ["ONLINE", "COD", "BANK_TRANSFER"] as const;

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const session = await requireSession();
  const raw = await searchParams;
  const { page, q, status } = listQuery(raw, STATUSES);
  const method = choice(raw, "method", METHODS);
  const assigned = choice(raw, "assigned", ["me", "none"]);
  const attention = choice(raw, "attention", ["true"]);
  const business = choice(raw, "business", ["true", "false"]);
  const result = await load(api.GET("/v1/admin/orders", { params: { query: { page, q, status, method, assigned, attention, business } } }));
  if (!result) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Orders</PageTitle>
      <p className="text-muted">Orders that were not paid in time are only listed when you search or choose that status.</p>
      <ListFilters
        q={q}
        searchLabel="Search by order number, name, email or phone"
        status={status}
        statuses={STATUSES.map((value) => ({ value, label: orderStatus[value].label }))}
        more={[
          { name: "method", label: "Payment", value: method, options: METHODS.map((value) => ({ value, label: paymentMethod[value] })) },
          { name: "business", label: "Buyers", value: business, options: [{ value: "true", label: "Businesses" }, { value: "false", label: "Retail customers" }] },
          { name: "assigned", label: "Assigned to", value: assigned, options: [{ value: "me", label: "Me" }, { value: "none", label: "Nobody" }] },
          { name: "attention", label: "Needs attention", value: attention, options: [{ value: "true", label: "Only these" }] },
        ]}
      />
      <ListExport list="orders" session={session} />
      <DataTable
        caption="Orders"
        rows={result.data}
        rowKey={(row) => row.id}
        empty="No orders here."
        columns={[
          { header: "Order", cell: (row) => <Link href={`/orders/${row.id}`} className={`${textLink} whitespace-nowrap`}>{row.number}</Link> },
          { header: "Placed", cell: (row) => formatDateTime(row.createdAt) },
          { header: "Buyer", cell: (row) => <>{row.buyer}<span className="block text-sm text-muted">{row.business && <strong className="text-herbal">Business, </strong>}{row.city}</span></> },
          {
            header: "Status",
            cell: (row) => (
              <span className="flex flex-wrap gap-2">
                <Badge tone={orderStatus[row.status].tone}>{orderStatus[row.status].label}</Badge>
                {row.attention && <Badge tone="danger">Needs attention</Badge>}
              </span>
            ),
          },
          { header: "Payment", cell: (row) => <><PaymentBadge paid={row.paid} /><span className="block pt-1 text-sm text-muted">{paymentMethod[row.paymentMethod]}</span></> },
          { header: "Units", align: "right", cell: (row) => row.units },
          { header: "Total", align: "right", cell: (row) => formatPaise(row.totalPaise) },
          { header: "Assigned to", cell: (row) => row.assignee?.name ?? <span className="text-muted">Nobody</span> },
        ]}
      />
      <Pager meta={result.meta} query={{ q, status, method, assigned, attention, business }} />
    </div>
  );
}
