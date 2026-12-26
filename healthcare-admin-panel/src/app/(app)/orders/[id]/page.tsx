import type { Metadata } from "next";
import Link from "next/link";
import { Address } from "@/components/address";
import { PaymentBadge } from "@/components/payment-badge";
import { RefundCard } from "@/components/refund-card";
import { TransferCard } from "@/components/transfer-card";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime, formatPaise, formatRate, orderStatus, paymentMethod, words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addTransfer } from "../../bank-transfers/actions";
import { addNote, assignOrder, bookCourier, cancelOrder, clearAttention, dispatchByHand, markDelivered, markUndelivered, reallocate, refundAmount, refundItems } from "../actions";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const order = await load(api.GET("/v1/admin/orders/{id}", { params: { path: { id } } }));
  if (!order) return <NoAccess />;

  const may = (permission: string) => session.permissions.includes(permission);
  const update = may("orders:update");
  const team = may("orders:assign") && may("employees:read") ? await load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "orders", pageSize: 100 } } })) : null;
  const { can, items } = order;
  const hiddenId = <input type="hidden" name="id" value={order.id} />;
  const itemName = (itemId: string) => {
    const item = items.find((row) => row.id === itemId);
    return item ? `${item.product.name}, ${item.name}` : "Unknown item";
  };
  const problems = order.picking.filter(({ problem }) => problem);
  const invoiceNote = <p className="text-muted">The invoice is issued now. After this, the order can only be corrected with a credit note.</p>;

  return (
    <div className="max-w-5xl space-y-6">
      <PageTitle
        action={
          <span className="flex flex-wrap gap-2">
            <Badge tone={orderStatus[order.status].tone}>{orderStatus[order.status].label}</Badge>
            <PaymentBadge {...order} />
          </span>
        }
      >
        Order {order.number}
      </PageTitle>

      {order.attention && (
        <section aria-label="Needs attention" className="space-y-3 rounded-2xl border border-danger bg-surface p-5">
          <p><strong className="text-danger">Needs attention:</strong> {order.attention}</p>
          {update && <ActionForm action={clearAttention} submitLabel="I have dealt with this" variant="secondary">{hiddenId}</ActionForm>}
        </section>
      )}

      <Panel title="Order">
        <Details
          items={[
            ["Placed", formatDateTime(order.createdAt)],
            ["Payment", paymentMethod[order.paymentMethod]],
            ["Buyer", order.businessName ? `${order.businessName} (business)` : order.billing.name],
            ...(order.gstin ? [["GSTIN", <span key="gstin" className="font-mono">{order.gstin}</span>] as [string, React.ReactNode]] : []),
            ["Email", order.email],
            ["Phone", order.phone],
            ["Assigned to", order.assignee?.name ?? "Nobody"],
            ...(order.reservedUntil ? [["Stock held until", formatDateTime(order.reservedUntil)] as [string, string]] : []),
            ...(order.buyerNote ? [["Note from the buyer", order.buyerNote] as [string, string]] : []),
            ...(order.cancelReason ? [["Why it was cancelled", order.cancelReason] as [string, string]] : []),
          ]}
        />
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          {order.organisationId && may("organisations:read") && <Link href={`/organisations/${order.organisationId}`} className={textLink}>Business account</Link>}
          <Link href={`/orders/${order.id}/packing-slip`} className={textLink}>Packing slip</Link>
          {may("invoices:read") && order.invoice && <Link href={`/invoices/${order.invoice.id}`} className={textLink}>Invoice {order.invoice.number}</Link>}
          {may("invoices:read") && order.creditNotes.map((note) => <Link key={note.id} href={`/credit-notes/${note.id}`} className={textLink}>Credit note {note.number}</Link>)}
        </p>
      </Panel>

      <Panel title="Items">
        <DataTable
          caption="Items"
          rows={items}
          rowKey={(row) => row.id}
          empty="No items."
          columns={[
            { header: "Item", cell: (row) => <>{row.product.name}, {row.name}<span className="block text-sm text-muted">{row.sku}</span></> },
            { header: "Units", align: "right", cell: (row) => row.quantity },
            { header: order.taxIncluded ? "Price with GST" : "Price without GST", align: "right", cell: (row) => formatPaise(row.unitPricePaise) },
            { header: "GST", align: "right", cell: (row) => <>{formatPaise(row.taxPaise)}<span className="block text-sm text-muted">{formatRate(row.taxRate)}</span></> },
            { header: "Total with GST", align: "right", cell: (row) => formatPaise(row.totalPaise) },
          ]}
        />
        <Details
          items={[
            ["Items", formatPaise(order.subtotalPaise)],
            ...(order.couponPaise ? [[`Coupon ${order.couponCode ?? ""}`, `-${formatPaise(order.couponPaise)}`] as [string, string]] : []),
            ["Delivery", order.shippingPaise ? formatPaise(order.shippingPaise) : "Free"],
            [order.taxIncluded ? "GST included" : "GST added", formatPaise(order.taxPaise)],
            ["Total", formatPaise(order.totalPaise)],
            ...(order.refundedPaise ? [["Refunded or being refunded", formatPaise(order.refundedPaise)] as [string, string]] : []),
          ]}
        />
      </Panel>

      <Panel title="Addresses">
        <div className="grid gap-6 sm:grid-cols-2">
          <div><h3 className="mb-1 text-sm text-muted">Deliver to</h3><Address {...order.shipping} /></div>
          <div><h3 className="mb-1 text-sm text-muted">Bill to</h3><Address {...order.billing} /></div>
        </div>
      </Panel>

      {order.picking.length > 0 && (
        <Panel title="Picking list">
          {problems.length > 0 && <p role="note" className="text-danger">{problems.length === 1 ? "One batch" : `${problems.length} batches`} on this list cannot be sent. Choose other batches first.</p>}
          <DataTable
            caption="Picking list"
            rows={order.picking}
            rowKey={(row) => `${row.itemId}:${row.batchNumber}`}
            empty="Nothing to pick."
            columns={[
              { header: "Item", cell: (row) => itemName(row.itemId) },
              { header: "Batch", cell: (row) => <span className="font-mono">{row.batchNumber}</span> },
              { header: "Expires", cell: (row) => formatDate(row.expiresOn) },
              { header: "Units", align: "right", cell: (row) => row.quantity },
              { header: "Check", cell: (row) => (row.problem ? <strong className="text-danger">{row.problem}</strong> : "Fine") },
            ]}
          />
          {update && can.reallocate && (
            <ActionForm action={reallocate} submitLabel="Choose other batches" variant="secondary">
              {hiddenId}
              <p className="text-muted">Gives these units back and holds the best batches that may be sold today.</p>
            </ActionForm>
          )}
        </Panel>
      )}

      {update && (can.dispatch || can.deliver || can.undelivered) && (
        <Panel title="Delivery">
          {can.dispatch && (
            <>
              <Reveal title="Book with the courier">
                {invoiceNote}
                <ActionForm action={bookCourier} submitLabel="Book courier and dispatch">{hiddenId}</ActionForm>
              </Reveal>
              <Reveal title="Type courier and tracking number">
                {invoiceNote}
                <ActionForm action={dispatchByHand} submitLabel="Dispatch order">
                  {hiddenId}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Courier" name="courierName" required maxLength={100} />
                    <FormField label="Tracking number" name="trackingNumber" required maxLength={100} />
                  </div>
                  <FormField label="Tracking link" name="trackingUrl" type="url" maxLength={300} placeholder="https://" />
                </ActionForm>
              </Reveal>
            </>
          )}
          {can.deliver && (
            <Reveal title="Mark as delivered">
              <p className="text-muted">{order.paymentMethod === "COD" ? "The cash counts as received, and the time for returns starts." : "The time for returns starts now."}</p>
              <ActionForm action={markDelivered} submitLabel="The buyer has it">{hiddenId}</ActionForm>
            </Reveal>
          )}
          {can.undelivered && (
            <Reveal title="Came back undelivered">
              <p className="text-muted">Check every unit. Only units that can be sold go back into stock. A paid order is refunded.</p>
              <ActionForm action={markUndelivered} submitLabel="Save what came back" variant="danger">
                {hiddenId}
                {items.map((item) => (
                  <fieldset key={item.id} className="grid gap-4 sm:grid-cols-2">
                    <legend className="mb-2 font-semibold">{itemName(item.id)}: {item.quantity} sent</legend>
                    <FormField label="Can be sold again" name={`sellable.${item.id}`} type="number" min={0} max={item.quantity} required />
                    <FormField label="Thrown away" name={`discarded.${item.id}`} type="number" min={0} max={item.quantity} required />
                  </fieldset>
                ))}
              </ActionForm>
            </Reveal>
          )}
        </Panel>
      )}

      {order.shipments.length > 0 && (
        <Panel title="Tracking">
          {order.shipments.map((shipment) => (
            <div key={shipment.trackingNumber} className="space-y-3">
              <p>
                {shipment.courierName}, <span className="font-mono">{shipment.trackingNumber}</span>, {words(shipment.status)}
                {shipment.trackingUrl && <> <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className={textLink}>Track parcel</a></>}
              </p>
              <ul className="space-y-1 text-muted">
                {shipment.events.map((event) => <li key={`${event.occurredAt}${event.status}`}>{formatDateTime(event.occurredAt)}: {words(event.status)}{event.place && `, ${event.place}`}</li>)}
              </ul>
            </div>
          ))}
        </Panel>
      )}

      {(order.transfers.length > 0 || (may("bank_transfers:update") && can.addTransfer)) && (
        <Panel title="Bank transfers">
          {order.transfers.map((transfer) => <TransferCard key={transfer.id} transfer={transfer} session={session} />)}
          {may("bank_transfers:update") && can.addTransfer && (
            <Reveal title="Enter a transfer you found in the bank account">
              <p>This confirms the payment at once. Do it only if <strong>{formatPaise(order.totalPaise)}</strong> has arrived.</p>
              <ActionForm action={addTransfer} submitLabel={`Confirm ${formatPaise(order.totalPaise)}`}>
                {hiddenId}
                <FormField label="Bank reference (UTR)" name="reference" required minLength={6} maxLength={40} autoComplete="off" />
              </ActionForm>
            </Reveal>
          )}
        </Panel>
      )}

      {(order.refunds.length > 0 || (may("refunds:create") && can.refund)) && (
        <Panel title="Refunds">
          {order.refunds.map((refund) => <RefundCard key={refund.id} refund={refund} session={session} />)}
          {may("refunds:create") && can.refund && (
            <>
              <p>Can still be refunded: <strong>{formatPaise(order.refundablePaise)}</strong></p>
              <Reveal title="Refund items">
                <ActionForm action={refundItems} submitLabel="Start refund" variant="danger">
                  {hiddenId}
                  {items.filter(({ refundableQuantity }) => refundableQuantity > 0).map(({ id: itemId, refundableQuantity: left, refundablePaise }) => (
                    <FormField key={itemId} label={itemName(itemId)} name={`quantity.${itemId}`} type="number" min={0} max={left} required defaultValue={0} hint={`Units, up to ${left}. All together: ${formatPaise(refundablePaise)}`} />
                  ))}
                  {order.shippingRefundablePaise > 0 && <FormSelect label={`Delivery charge, ${formatPaise(order.shippingRefundablePaise)}`} name="shipping" required defaultValue="no" options={[{ value: "no", label: "Keep it" }, { value: "yes", label: "Refund it" }]} />}
                  <FormTextArea label="Reason" name="reason" required maxLength={500} />
                </ActionForm>
              </Reveal>
              <Reveal title="Refund an amount">
                <ActionForm action={refundAmount} submitLabel="Start refund" variant="danger">
                  {hiddenId}
                  <FormField label="Amount in rupees" name="amountPaise" inputMode="decimal" required hint={`Up to ${formatPaise(order.refundablePaise)}`} />
                  <FormTextArea label="Reason" name="reason" required maxLength={500} />
                </ActionForm>
              </Reveal>
            </>
          )}
        </Panel>
      )}

      {team && (
        <Panel title="Assign">
          <ActionForm action={assignOrder} submitLabel="Save assignment" variant="secondary">
            {hiddenId}
            <FormSelect label="Employee" name="employeeId" defaultValue={order.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map((person) => ({ value: person.id, label: person.name }))]} />
          </ActionForm>
        </Panel>
      )}

      {update && can.cancel && (
        <Panel title="Cancel">
          <Reveal title="Cancel this order">
            <p className="text-muted">The stock is given back{order.paid && " and the refund starts"}. This cannot be undone.</p>
            <ActionForm action={cancelOrder} submitLabel="Cancel order" variant="danger">
              {hiddenId}
              <FormTextArea label="Reason, shown to the buyer" name="reason" required maxLength={300} />
            </ActionForm>
          </Reveal>
        </Panel>
      )}

      <Panel title="Notes for staff">
        <ul className="space-y-4">
          {order.notes.map((note) => (
            <li key={note.id} className="border-l-2 border-line pl-4">
              <p className="whitespace-pre-line break-words">{note.body}</p>
              <p className="text-sm text-muted">{note.by}, {formatDateTime(note.createdAt)}</p>
            </li>
          ))}
        </ul>
        {update && (
          <ActionForm action={addNote} submitLabel="Add note" variant="secondary">
            {hiddenId}
            <FormTextArea label="New note" name="body" required maxLength={2000} hint="Buyers never see notes." />
          </ActionForm>
        )}
      </Panel>

      <Panel title="History">
        <ol className="space-y-4">
          {order.history.map((step) => (
            <li key={`${step.createdAt}${step.status}`} className="border-l-2 border-line pl-4">
              <p className="font-semibold">{orderStatus[step.status].label}</p>
              <p className="text-sm text-muted">{step.by}, {formatDateTime(step.createdAt)}</p>
              {step.note && <p className="mt-1">{step.note}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
