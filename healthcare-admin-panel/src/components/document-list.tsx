import Link from "next/link";
import { ExportForm, PeriodBoxes, thisMonth, type Period } from "@/components/export-form";
import { DataTable } from "@/components/ui/data-table";
import { PageTitle, Pager, Panel, textLink } from "@/components/ui/page-parts";
import { Tabs } from "@/components/ui/tabs";
import type { components } from "@/lib/api/schema";
import { formatDate, formatPaise } from "@/lib/labels";
import type { Session } from "@/lib/session";

type ListProps = {
  kind: "INVOICES" | "CREDIT_NOTES";
  q?: string;
  period: Period;
  list: { data: components["schemas"]["TaxDocumentRow"][]; meta: { page: number; pageSize: number; total: number } };
  session: Session;
};
const KINDS = { INVOICES: { title: "Invoices", href: "/invoices" }, CREDIT_NOTES: { title: "Credit notes", href: "/credit-notes" } };

/** The lists of invoices and credit notes work in the same way. */
export function DocumentList({ kind, q, period, list, session }: ListProps) {
  const { title, href } = KINDS[kind];
  return (
    <div className="space-y-6">
      <PageTitle>{title}</PageTitle>
      <Tabs label="Tax documents" current={href} items={Object.values(KINDS).map((item) => ({ href: item.href, label: item.title }))} />
      <form className="flex flex-wrap items-end gap-3">
        <label className="block w-full flex-1 basis-60">
          <span className="mb-1.5 block font-semibold">Search by number, order or buyer</span>
          <input type="search" name="q" defaultValue={q} maxLength={100} className="min-h-11 w-full rounded-xl border border-control bg-surface px-3" />
        </label>
        <PeriodBoxes {...period} />
        <button type="submit" className="min-h-11 rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised">Show</button>
      </form>
      <DataTable
        caption={title}
        rows={list.data}
        rowKey={(row) => row.id}
        empty="Nothing here yet."
        columns={[
          { header: "Number", cell: (row) => <Link href={`${href}/${row.id}`} className={`${textLink} whitespace-nowrap`}>{row.number}</Link> },
          { header: "Date", cell: (row) => formatDate(row.issuedOn) },
          { header: "Buyer", cell: (row) => row.buyerName },
          { header: "Order", cell: (row) => (session.permissions.includes("orders:read") ? <Link href={`/orders/${row.order.id}`} className={textLink}>{row.order.number}</Link> : row.order.number) },
          { header: "Total", align: "right", cell: (row) => formatPaise(row.totalPaise) },
        ]}
      />
      <Pager meta={list.meta} query={{ q, ...period }} />
      {session.permissions.includes("invoices:export") && (
        <Panel title="Export for accounting">
          <p className="text-muted">One line for each product, for up to 100 days at a time.</p>
          <ExportForm action="/invoices/export" period={period.from || period.to ? period : thisMonth()}>
            <input type="hidden" name="kind" value={kind} />
          </ExportForm>
        </Panel>
      )}
    </div>
  );
}
