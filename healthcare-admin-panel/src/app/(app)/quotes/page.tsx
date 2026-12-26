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
import { QUOTE_STATUSES, quoteStatus } from "./labels";

export const metadata: Metadata = { title: "Quotes" };

export default async function QuotesPage({ searchParams }: PageProps<"/quotes">) {
  const session = await requireSession();
  const raw = await searchParams;
  const query = { ...listQuery(raw, QUOTE_STATUSES), assigned: choice(raw, "assigned", ["me", "none"]) };
  const quotes = await load(api.GET("/v1/admin/quotes", { params: { query } }));
  if (!quotes) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Quotes</PageTitle>
      <ListFilters
        q={query.q}
        status={query.status}
        searchLabel="Search by quote number, business or email"
        statuses={QUOTE_STATUSES.map((value) => ({ value, label: quoteStatus[value].label }))}
        more={[{ name: "assigned", label: "Assigned to", value: query.assigned, options: [{ value: "me", label: "Me" }, { value: "none", label: "Nobody" }] }]}
      />
      <ListExport list="quotes" session={session} />
      <DataTable
        caption="Quotes"
        rows={quotes.data}
        rowKey={(row) => row.id}
        empty="No quotes here."
        columns={[
          { header: "Quote", cell: (row) => <Link href={`/quotes/${row.id}`} className={textLink}>{row.number}</Link> },
          { header: "Business", cell: (row) => row.business.name },
          { header: "Status", cell: (row) => <Badge tone={quoteStatus[row.status].tone}>{quoteStatus[row.status].label}</Badge> },
          { header: "Products", align: "right", cell: (row) => row.productCount },
          { header: "Asked", cell: (row) => formatDate(row.createdAt) },
          { header: "Valid until", cell: (row) => (row.validUntil ? formatDate(row.validUntil) : <span className="text-muted">Not set</span>) },
          { header: "Assigned to", cell: (row) => row.assignee?.name ?? <span className="text-muted">Nobody</span> },
        ]}
      />
      <Pager meta={quotes.meta} query={{ q: query.q, status: query.status, assigned: query.assigned }} />
    </div>
  );
}
