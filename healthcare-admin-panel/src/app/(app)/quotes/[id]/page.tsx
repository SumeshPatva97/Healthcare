import type { Metadata } from "next";
import Link from "next/link";
import { Address } from "@/components/address";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime, formatPaise, formatRate, paiseText } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { assignQuote, declineQuote, saveQuote, sendQuote } from "../actions";
import { quoteStatus } from "../labels";

export const metadata: Metadata = { title: "Quote" };

export default async function QuotePage({ params }: PageProps<"/quotes/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const quote = await load(api.GET("/v1/admin/quotes/{id}", { params: { path: { id } } }));
  if (!quote) return <NoAccess />;

  const may = (permission: string) => session.permissions.includes(permission);
  const team = may("quotes:assign") && may("employees:read") ? await load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "quotes", pageSize: 100 } } })) : null;
  const { status, items, totals, order } = quote;
  const open = status === "REQUESTED" || status === "SENT";
  const edit = open && may("quotes:update");
  const missing = [quote.shippingPaise === null && "the delivery charge", !quote.validUntil && "the last day to accept"].filter(Boolean).join(" and ");
  const hidden = (
    <>
      <input type="hidden" name="id" value={quote.id} />
      <input type="hidden" name="updatedAt" value={quote.updatedAt} />
    </>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageTitle action={<Badge tone={quoteStatus[status].tone}>{quoteStatus[status].label}</Badge>}>Quote {quote.number}</PageTitle>

      <Panel title="Request">
        <Details
          items={[
            ["Business", may("organisations:read") ? <Link key="business" href={`/organisations/${quote.business.id}`} className={textLink}>{quote.business.name}</Link> : quote.business.name],
            ["Asked by", `${quote.customer.name}, ${quote.customer.email}`],
            ["Asked", formatDateTime(quote.createdAt)],
            ["Assigned to", quote.assignee?.name ?? "Nobody"],
            ...(quote.sentAt ? [["Sent", formatDateTime(quote.sentAt)] as [string, string]] : []),
            ...(quote.validUntil ? [["Can be accepted until", formatDate(quote.validUntil)] as [string, string]] : []),
            ...(order ? [["Order", may("orders:read") ? <Link key="order" href={`/orders/${order.id}`} className={textLink}>{order.number}</Link> : order.number] as [string, React.ReactNode]] : []),
            ["Deliver to", <Address key="address" {...quote.shipping} />],
          ]}
        />
        {quote.buyerNote && <div><h3 className="text-sm text-muted">Note from the buyer</h3><p className="break-words whitespace-pre-line">{quote.buyerNote}</p></div>}
        {quote.staffNote && !edit && <div><h3 className="text-sm text-muted">Our message</h3><p className="break-words whitespace-pre-line">{quote.staffNote}</p></div>}
      </Panel>

      <Panel title="Products">
        <DataTable
          caption="Products"
          rows={items}
          rowKey={(row) => row.id}
          empty="No products."
          columns={[
            { header: "Product", cell: (row) => <>{row.product.name}, {row.name}<span className="block text-sm text-muted">{row.sku}</span>{open && row.problem && <span className="block text-sm text-danger">{row.problem}</span>}</> },
            { header: "Units", align: "right", cell: (row) => row.quantity },
            { header: "In stock", align: "right", cell: (row) => row.available },
            { header: "MRP with GST", align: "right", cell: (row) => formatPaise(row.mrpPaise) },
            { header: "Normal price", align: "right", cell: (row) => formatPaise(row.listPricePaise) },
            { header: "Offered price", align: "right", cell: (row) => <strong>{formatPaise(row.unitPricePaise)}</strong> },
            { header: "GST", align: "right", cell: (row) => formatRate(row.taxRate) },
            { header: "Total", align: "right", cell: (row) => formatPaise(row.unitPricePaise * row.quantity) },
          ]}
        />
        <p className="text-sm text-muted">Prices are without GST unless it says otherwise.</p>
        <Details
          items={[
            ["Products", formatPaise(totals.subtotalPaise)],
            ["Delivery", quote.shippingPaise === null ? "Not set" : formatPaise(totals.shippingPaise)],
            ["GST", formatPaise(totals.taxPaise)],
            ["Total", formatPaise(totals.totalPaise)],
          ]}
        />
      </Panel>

      {edit && (
        <Panel title="Set prices">
          {status === "SENT" && <p className="text-warning">The buyer can accept this quote now. If you save a change, they cannot accept it until it is sent again.</p>}
          <ActionForm action={saveQuote} submitLabel="Save quote" variant="secondary">
            {hidden}
            {items.map((item) => (
              <fieldset key={item.id} className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-2 font-semibold">{item.product.name}, {item.name}</legend>
                <FormField label="Price for one unit in rupees, without GST" name={`unitPricePaise.${item.id}`} inputMode="decimal" required defaultValue={paiseText(item.unitPricePaise)} hint={`Normal price ${formatPaise(item.listPricePaise)}. MRP ${formatPaise(item.mrpPaise)} with GST.`} />
                <FormField label="Units" name={`quantity.${item.id}`} type="number" min={1} required defaultValue={item.quantity} hint={`${item.available} in stock`} />
              </fieldset>
            ))}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Delivery charge in rupees, without GST" name="shippingPaise" inputMode="decimal" defaultValue={paiseText(quote.shippingPaise)} hint={`By weight it would be ${formatPaise(quote.usualShippingPaise)}. Type 0 for free delivery.`} />
              <FormField label="Last day to accept" name="validUntil" type="date" defaultValue={quote.validUntil ?? ""} />
            </div>
            <FormTextArea label="Message to the buyer" name="staffNote" maxLength={1000} defaultValue={quote.staffNote ?? ""} />
          </ActionForm>
        </Panel>
      )}

      {status === "REQUESTED" && may("quotes:approve") && (
        <Panel title="Send">
          {missing ? <p className="text-muted">Set {missing} first, and save the quote.</p> : (
            <ActionForm action={sendQuote} submitLabel={`Send quote of ${formatPaise(totals.totalPaise)}`}>
              {hidden}
              <p className="text-muted">We email the buyer, who can then accept these prices. Save your changes above first.</p>
            </ActionForm>
          )}
        </Panel>
      )}
      {status === "REQUESTED" && edit && !may("quotes:approve") && <p className="text-muted">A manager checks the prices and sends the quote.</p>}

      {edit && (
        <Panel title="Decline">
          <Reveal title="Decline this quote">
            <ActionForm action={declineQuote} submitLabel="Decline quote" variant="danger">
              {hidden}
              <FormTextArea label="Reason, shown to the buyer" name="reason" required maxLength={1000} />
            </ActionForm>
          </Reveal>
        </Panel>
      )}
      {team && (
        <Panel title="Assign">
          <ActionForm action={assignQuote} submitLabel="Save assignment" variant="secondary">
            {hidden}
            <FormSelect label="Employee" name="employeeId" defaultValue={quote.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map((person) => ({ value: person.id, label: person.name }))]} />
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
