import type { Metadata } from "next";
import Link from "next/link";
import { AddressFields } from "@/components/address-fields";
import { Totals } from "@/components/orders/totals";
import { Panel } from "@/components/panel";
import { PostalAddress } from "@/components/postal-address";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormCheckbox, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { formatDate, formatDateTime } from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { orderPath } from "@/lib/orders";
import { required } from "../../require";
import { acceptQuote, declineQuote } from "../actions";
import { PaymentChoice } from "../payment-choice";
import { QUOTE_STATUS, type StoreQuote } from "../status";

export const metadata: Metadata = { title: "Your quote" };

function Items({ quote: { items, totals } }: { quote: StoreQuote }) {
  return (
    <Panel title="Products" intro="Prices are for one unit, without GST.">
      <ul className="divide-y divide-line">
        {items.map(({ variantId, product, name, quantity, listPricePaise, unitPricePaise, problem }) => (
          <li key={variantId} className="space-y-1 py-3 first:pt-0">
            <p className="flex justify-between gap-4">
              <span className="min-w-0 break-words"><Link href={`/products/${product.slug}`} className="font-semibold hover:underline">{product.name}</Link> <span className="text-muted">{name} x {quantity}</span></span>
              {unitPricePaise !== null && <strong>{formatPaise(unitPricePaise * quantity)}</strong>}
            </p>
            {unitPricePaise !== null && <p>Your price in this quote: <strong>{formatPaise(unitPricePaise)}</strong></p>}
            <p className="text-sm text-muted">Your normal price: {formatPaise(listPricePaise)}</p>
            {problem && <p className="text-sm font-semibold text-danger">{problem}</p>}
          </li>
        ))}
      </ul>
      {totals && <div className="mt-2 border-t border-line pt-5"><Totals totals={{ ...totals, taxIncluded: false, couponPaise: 0 }} /></div>}
    </Panel>
  );
}

export default async function QuotePage({ params }: PageProps<"/account/quotes/[id]">) {
  const { id } = await params;
  const quote = await required(api.GET("/v1/store/quotes/{id}", { params: { path: { id } } }));
  const { label, tone, meaning } = QUOTE_STATUS[quote.status];
  const { totals, order, message, buyerNote, shipping } = quote;
  const sent = quote.status === "SENT";
  return (
    <>
      <div className="space-y-3">
        <h1 className="text-3xl font-extrabold break-words">Quote {quote.number}</h1>
        <p className="flex flex-wrap items-center gap-3"><Badge tone={tone}>{label}</Badge> <span className="text-muted">Asked on {formatDateTime(quote.createdAt)}</span></p>
        <p>{meaning}</p>
        {order && <p><TextLink href={orderPath(order.id)}>Order {order.number}</TextLink></p>}
        {sent && quote.validUntil && <p className="font-semibold">You can accept until {formatDate(quote.validUntil)}.</p>}
      </div>
      {message && <Panel title="Message from our team"><p className="break-words whitespace-pre-line">{message}</p></Panel>}
      <Items quote={quote} />
      <Panel title="Delivery address">
        <PostalAddress address={shipping} />
        {buyerNote && <div className="mt-5"><h3 className="text-muted">Your note</h3><p className="break-words whitespace-pre-line">{buyerNote}</p></div>}
      </Panel>
      {sent && !quote.canAccept && <Panel title="Accept this quote"><p>We cannot supply everything in this quote right now, so it cannot be accepted yet. Please try again later or contact us.</p></Panel>}
      {quote.canAccept && totals && (
        <Panel title="Accept this quote" intro="This places the order. We hold the products while you pay.">
          <ActionForm action={acceptQuote.bind(null, quote.id)} submitLabel={`Accept and order for ${formatPaise(totals.totalPaise)}`} noValidate>
            <input type="hidden" name="expectedTotalPaise" value={totals.totalPaise} />
            {/* Used when the billing address has no number of its own. */}
            <input type="hidden" name="phone" value={shipping.phone} />
            <PaymentChoice />
            <div className="group space-y-5">
              <FormCheckbox name="billingSame" label="The billing address is the same as the delivery address" defaultChecked />
              <div className="space-y-5 group-has-[[name=billingSame]:checked]:hidden"><AddressFields kind="billing" /></div>
            </div>
          </ActionForm>
        </Panel>
      )}
      {quote.canDecline && (
        <Panel title={sent ? "Not what you need?" : "Changed your mind?"}>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-text">{sent ? "Decline this quote" : "Take back this request"}</summary>
            <div className="mt-3">
              <ActionForm action={declineQuote.bind(null, quote.id)} submitLabel={sent ? "Yes, decline it" : "Yes, take it back"} variant="danger">
                <FormTextArea label="Would you like to tell us why?" name="reason" maxLength={400} />
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}
    </>
  );
}
