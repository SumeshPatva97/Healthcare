import type { Metadata } from "next";
import { TransferCard } from "@/components/transfer-card";
import { ListFilters, NoAccess, Pager, PageTitle } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { transferStatus } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Bank transfers" };

const STATUSES = ["SUBMITTED", "CONFIRMED", "REJECTED"] as const;

export default async function BankTransfersPage({ searchParams }: PageProps<"/bank-transfers">) {
  const session = await requireSession();
  const { page, q, status } = listQuery(await searchParams, STATUSES);
  const result = await load(api.GET("/v1/admin/bank-transfers", { params: { query: { page, q, status } } }));
  if (!result) return <NoAccess />;
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Bank transfers</PageTitle>
      <p className="text-muted">Compare each one with the bank statement. The ones that wait come first.</p>
      <ListFilters q={q} searchLabel="Search by reference, order number or business" status={status} statuses={STATUSES.map((value) => ({ value, label: transferStatus[value].label }))} />
      {result.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No bank transfers here.</p>}
      {result.data.map((transfer) => <TransferCard key={transfer.id} transfer={transfer} session={session} />)}
      <Pager meta={result.meta} query={{ q, status }} />
    </div>
  );
}
