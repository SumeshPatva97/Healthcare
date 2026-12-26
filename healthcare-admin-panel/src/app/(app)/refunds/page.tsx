import type { Metadata } from "next";
import { ListExport } from "@/components/export-form";
import { RefundCard } from "@/components/refund-card";
import { ListFilters, NoAccess, Pager, PageTitle } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { refundStatus } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Refunds" };

const STATUSES = ["REQUESTED", "APPROVED", "COMPLETED", "REJECTED"] as const;

export default async function RefundsPage({ searchParams }: PageProps<"/refunds">) {
  const session = await requireSession();
  const raw = await searchParams;
  const { page, q, status } = listQuery(raw, STATUSES);
  const stuck = choice(raw, "stuck", ["true"]);
  const result = await load(api.GET("/v1/admin/refunds", { params: { query: { page, q, status, stuck } } }));
  if (!result) return <NoAccess />;
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Refunds</PageTitle>
      <p className="text-muted">A refund starts on the page of its order. Large refunds need a second person.</p>
      <ListFilters
        q={q}
        searchLabel="Search by order number or email"
        status={status}
        statuses={STATUSES.map((value) => ({ value, label: refundStatus[value].label }))}
        more={[{ name: "stuck", label: "Could not be sent", value: stuck, options: [{ value: "true", label: "Only these" }] }]}
      />
      <ListExport list="refunds" session={session} />
      {result.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No refunds here.</p>}
      {result.data.map((refund) => <RefundCard key={refund.id} refund={refund} session={session} />)}
      <Pager meta={result.meta} query={{ q, status, stuck }} />
    </div>
  );
}
