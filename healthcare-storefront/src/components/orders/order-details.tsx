import Link from "next/link";
import type { ReactNode } from "react";
import { cancelOrder, confirmCode, orderAgain, sendCode, sendTransfer } from "@/app/orders/actions";
import { LinkButton } from "@/components/link-button";
import { Panel } from "@/components/panel";
import { PostalAddress } from "@/components/postal-address";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { orderPage, orderState, orderSteps, PAYMENT_METHODS, REFUND_STATUS, RETURN_STATUS, returnPath, SHIPMENT_STATUS, timeLeft, TRANSFER_STATUS, type StoreOrder, type StoreReturn } from "@/lib/orders";
import { RefundDetailsForm } from "./refund-details";
import { Totals } from "./totals";

type Holder = { id: string; key?: string };

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
      {rows.filter(([, value]) => value).map(([name, value]) => <div key={name} className="sm:contents"><dt className="text-muted">{name}</dt><dd className="font-semibold break-words">{value}</dd></div>)}
    </dl>
  );
}

function BankTransfer({ order, holder, time }: { order: StoreOrder; holder: Holder; time: ReactNode }) {
  const { bank, transfers, can, number, totalPaise } = order;
  return (
    <Panel title="Bank transfer">
      <div className="space-y-6">
        {can.sendTransfer && time}
        {bank && <Facts rows={[["Amount", formatPaise(totalPaise)], ["Account name", bank.accountName], ["Account number", bank.accountNumber], ["IFSC", bank.ifsc], ["Bank", bank.bankName], ["Message to write", number]]} />}
        {transfers.length > 0 && (
          <ul className="space-y-3">
            {transfers.map(({ reference, status, note, createdAt }) => (
              <li key={`${reference}-${createdAt}`}>
                <p className="flex flex-wrap items-center gap-2"><span className="break-all">Reference {reference}</span> <Badge tone={TRANSFER_STATUS[status].tone}>{TRANSFER_STATUS[status].label}</Badge></p>
                <p className="text-sm text-muted">Sent {formatDateTime(createdAt)}</p>
                {note && <p className="mt-1 whitespace-pre-line">{note}</p>}
              </li>
            ))}
          </ul>
        )}
        {can.sendTransfer && (
          <ActionForm action={sendTransfer.bind(null, holder)} submitLabel="Send reference">
            <FormField label="Transfer reference (UTR)" name="reference" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} hint="Your bank shows it after you have sent the money." />
          </ActionForm>
        )}
      </div>
    </Panel>
  );
}

/** What the buyer has to do now, if anything. */
function NextStep({ order, holder }: { order: StoreOrder; holder: Holder }) {
  const { can, reservedUntil, totalPaise, phone, bank, transfers } = order;
  const left = reservedUntil && timeLeft(reservedUntil);
  const time = left && <p className="font-semibold text-warning">Time left: {left}. After that we close the order.</p>;
  return (
    <>
      {can.pay && (
        <Panel title="Pay for your order">
          <div className="space-y-4">
            {time}
            {/* Opening the payment page starts a payment, so it must not be loaded ahead. */}
            <p><LinkButton href={orderPage(holder.id, "pay", holder.key)} prefetch={false}>Pay {formatPaise(totalPaise)}</LinkButton></p>
            <p className="text-muted">Have you just paid? It can take a few minutes to arrive. Refresh this page, and do not pay again.</p>
          </div>
        </Panel>
      )}
      {can.confirmCode && (
        <Panel title="Confirm your order" intro={`We sent a 6-digit code to ${phone}. It works for 10 minutes.`}>
          <div className="space-y-6">
            {time}
            <ActionForm action={confirmCode.bind(null, holder)} submitLabel="Confirm order">
              <FormField label="6-digit code" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
            </ActionForm>
            <ActionForm action={sendCode.bind(null, holder)} submitLabel="Send a new code" variant="secondary" className="space-y-2" />
          </div>
        </Panel>
      )}
      {(bank || transfers.length > 0) && <BankTransfer order={order} holder={holder} time={time} />}
      {can.addRefundDetails && (
        <Panel title="Where should we send your refund?" intro="We cannot return the money in the way you paid, so we need a UPI ID or a bank account. We use it only for this refund.">
          <RefundDetailsForm holder={holder} />
        </Panel>
      )}
    </>
  );
}

function Progress({ order }: { order: StoreOrder }) {
  return (
    <Panel title="Progress">
      <ol className="space-y-3">
        {orderSteps(order).map(({ label, at, state }) => (
          <li key={label} className={`border-l-4 pl-4 ${state === "done" ? "border-accent" : "border-line text-muted"}`}>
            <p className="font-semibold">{label}{state === "next" && <span className="font-normal"> (not yet)</span>}</p>
            {at && <p className="text-sm text-muted">{formatDateTime(at)}</p>}
          </li>
        ))}
      </ol>
      {order.shipments.map((shipment) => (
        <section key={shipment.trackingNumber} aria-label={`Parcel ${shipment.trackingNumber}`} className="mt-6 space-y-3 border-t border-line pt-5">
          <Facts rows={[["Courier", shipment.courierName], ["Tracking number", shipment.trackingNumber], ["Parcel", SHIPMENT_STATUS[shipment.status]]]} />
          {shipment.trackingUrl && <p><a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-text underline underline-offset-4">Track it on the courier&rsquo;s website</a></p>}
          {shipment.events.length > 0 && (
            <ul className="space-y-1 text-sm">
              {shipment.events.map((event, index) => <li key={index}><span className="text-muted">{formatDateTime(event.occurredAt)}</span> {event.status}{event.place && `, ${event.place}`}</li>)}
            </ul>
          )}
        </section>
      ))}
    </Panel>
  );
}

function Items({ order }: { order: StoreOrder }) {
  return (
    <Panel title="Products">
      <ul className="mb-5 divide-y divide-line border-b border-line">
        {order.items.map(({ id, product, name, quantity, unitPricePaise }) => (
          <li key={id} className="flex justify-between gap-4 py-3 first:pt-0">
            <div className="min-w-0">
              <p className="font-semibold break-words"><Link href={`/products/${product.slug}`} className="hover:underline">{product.name}</Link></p>
              <p className="text-sm text-muted">{name}. {quantity} x {formatPaise(unitPricePaise)}</p>
            </div>
            <strong>{formatPaise(unitPricePaise * quantity)}</strong>
          </li>
        ))}
      </ul>
      <Totals totals={order} couponCode={order.couponCode} />
    </Panel>
  );
}

function Money({ order, holder }: { order: StoreOrder; holder: Holder }) {
  const { invoice, creditNotes, refunds, paid, paymentMethod } = order;
  return (
    <Panel title="Payment and documents">
      <Facts rows={[["Payment", `${PAYMENT_METHODS[paymentMethod].label}, ${paid ? "paid" : "not paid"}`]]} />
      {refunds.length > 0 && (
        <ul className="mt-4 space-y-2">
          {refunds.map(({ id, amountPaise, status, needsDetails, completedAt }) => {
            const { label, tone } = needsDetails ? { label: "We need your details", tone: "warning" as const } : REFUND_STATUS[status];
            return <li key={id} className="flex flex-wrap items-center gap-2">Refund of {formatPaise(amountPaise)} <Badge tone={tone}>{label}</Badge>{completedAt && <span className="text-sm text-muted">{formatDate(completedAt)}</span>}</li>;
          })}
        </ul>
      )}
      {(invoice || creditNotes.length > 0) && (
        <ul className="mt-4">
          {invoice && <li className="py-2"><TextLink href={orderPage(holder.id, "invoice", holder.key)}>Invoice {invoice.number}</TextLink></li>}
          {creditNotes.map((note) => <li key={note.id} className="py-2"><TextLink href={orderPage(holder.id, `credit-notes/${note.id}`, holder.key)}>Credit note {note.number}, {formatPaise(note.totalPaise)}</TextLink></li>)}
        </ul>
      )}
    </Panel>
  );
}

function Returns({ returns }: { returns: StoreReturn[] }) {
  if (!returns.length) return null;
  return (
    <Panel title="Returns">
      <ul className="space-y-4">
        {returns.map(({ id, status, items, note, createdAt }) => (
          <li key={id} className="space-y-1">
            <p className="flex flex-wrap items-center gap-2">Asked for on {formatDate(createdAt)} <Badge tone={RETURN_STATUS[status].tone}>{RETURN_STATUS[status].label}</Badge></p>
            <p className="text-muted">{items.map(({ name, quantity }) => `${name} x ${quantity}`).join(", ")}</p>
            {note && <p className="whitespace-pre-line">{note}</p>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** One order as its buyer sees it. `accessKey` is the key from a guest's link and stays in links to our own pages only. */
export function OrderDetails({ order, returns, accessKey }: { order: StoreOrder; returns: StoreReturn[]; accessKey?: string }) {
  const holder = { id: order.id, key: accessKey };
  const { label, tone, meaning } = orderState(order);
  const { can, returnUntil } = order;
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-extrabold break-words">Order {order.number}</h1>
        <p className="flex flex-wrap items-center gap-3"><Badge tone={tone}>{label}</Badge> <span className="text-muted">Ordered {formatDateTime(order.createdAt)}</span></p>
        <p>{meaning}</p>
        {order.cancelReason && <p>Reason: {order.cancelReason}</p>}
      </div>
      <NextStep order={order} holder={holder} />
      <Progress order={order} />
      <Items order={order} />
      <Panel title="Addresses">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div><h3 className="mb-1 text-muted">Delivery</h3><PostalAddress address={order.shipping} /></div>
          <div><h3 className="mb-1 text-muted">Billing</h3><PostalAddress address={order.billing} /></div>
        </div>
        <div className="mt-6"><Facts rows={[["Email", order.email], ["Mobile number", order.phone], ["Business", order.businessName], ["GSTIN", order.gstin], ["Your note", order.buyerNote]]} /></div>
      </Panel>
      <Returns returns={returns} />
      <Money order={order} holder={holder} />
      <Panel title="More">
        <div className="space-y-5">
          {can.return && <p><TextLink href={returnPath(order.id, accessKey)}>Return an item</TextLink>{returnUntil && <span className="text-muted">, until {formatDate(returnUntil)}</span>}</p>}
          <ActionForm action={orderAgain.bind(null, holder)} submitLabel="Order again" variant="secondary" className="space-y-2" />
          {can.cancel && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-text">Cancel this order</summary>
              <div className="mt-3">
                <p className="mb-5">The whole order is cancelled. {order.paid && "We refund what you paid. "}This cannot be undone.</p>
                <ActionForm action={cancelOrder.bind(null, holder)} submitLabel="Yes, cancel the order" variant="danger">
                  <FormTextArea label="Why do you want to cancel?" name="reason" maxLength={300} />
                </ActionForm>
              </div>
            </details>
          )}
        </div>
      </Panel>
    </div>
  );
}
