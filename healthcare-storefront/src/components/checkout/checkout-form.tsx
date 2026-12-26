"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { askForQuote, placeOrder } from "@/app/checkout/actions";
import { AddressFields } from "@/components/address-fields";
import { Totals } from "@/components/orders/totals";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormCheckbox, FormContext, FormField, FormTextArea, useFormResult } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import type { Cart } from "@/lib/cart";
import { deliveryText, type CheckoutPreview, type CheckoutState } from "@/lib/checkout";
import type { Address } from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/orders";

type CheckoutFormProps = {
  preview: CheckoutPreview;
  /** Made on the server for each page view. The same key can never create two orders. */
  idempotencyKey: string;
  contact: { email: string; phone: string } | null;
  addresses: Address[];
  chosen?: Address;
};

const usePreview = (first: CheckoutPreview) => (useFormResult() as CheckoutState).preview ?? first;

/** Keeps the first key, also when the page is loaded again after an error. */
function FormKey({ value }: { value: string }) {
  const [first] = useState(value);
  return <input type="hidden" name="idempotencyKey" value={useFormResult().values?.idempotencyKey ?? first} />;
}

const choice = "flex min-h-11 flex-col justify-center rounded-xl border border-control px-4 py-2 hover:bg-raised aria-[current=true]:border-accent aria-[current=true]:ring-1 aria-[current=true]:ring-accent";

/** Each saved address is a link that fills in the fields below, so choosing works without JavaScript. */
function SavedAddresses({ addresses, chosen }: Pick<CheckoutFormProps, "addresses" | "chosen">) {
  if (!addresses.length) return null;
  const link = (id: string, current: boolean, content: ReactNode) => (
    <li key={id}><Link href={`/checkout?address=${id}`} replace scroll={false} aria-current={current ? "true" : undefined} className={choice}>{content}</Link></li>
  );
  return (
    <nav aria-label="Your saved addresses" className="mb-5">
      <ul className="grid gap-3 sm:grid-cols-2">
        {addresses.map((address) => link(address.id, address.id === chosen?.id, <><strong>{address.name}</strong><span className="text-sm text-muted">{address.line1}, {address.city} {address.pincode}</span></>))}
        {link("new", !chosen, <strong>Another address</strong>)}
      </ul>
    </nav>
  );
}

function ShippingFields({ addresses, chosen }: Pick<CheckoutFormProps, "addresses" | "chosen">) {
  const result = useFormResult();
  const id = chosen?.id ?? "new";
  // What was typed for one address must not appear in another one chosen after that.
  const own = !result.values || result.values.addressId === id;
  return (
    <>
      <SavedAddresses addresses={addresses} chosen={chosen} />
      <input type="hidden" name="addressId" value={id} />
      <FormContext value={own ? result : {}}>
        <div key={id} className="space-y-5"><AddressFields kind="shipping" address={chosen} /></div>
      </FormContext>
    </>
  );
}

function Methods({ methods }: Pick<CheckoutPreview, "methods">) {
  const { values, fields } = useFormResult();
  const wanted = values?.paymentMethod ?? methods.find(({ allowed }) => allowed)?.method;
  const error = fields?.paymentMethod;
  const id = useId();
  return (
    <fieldset aria-describedby={error && id} data-invalid={error ? true : undefined} className="space-y-3">
      <legend className="sr-only">How do you want to pay?</legend>
      {methods.map(({ method, allowed, reason }) => {
        const checked = allowed && method === wanted;
        return (
          <label key={`${method}-${checked}`} className={`flex gap-3 rounded-xl border border-control p-4 has-checked:border-accent has-checked:ring-1 has-checked:ring-accent ${allowed ? "" : "text-muted"}`}>
            <input type="radio" name="paymentMethod" value={method} required defaultChecked={checked} disabled={!allowed} className="mt-0.5 size-5 shrink-0 accent-accent" />
            <span><strong>{PAYMENT_METHODS[method].label}</strong><span className="block text-sm text-muted">{allowed ? PAYMENT_METHODS[method].about : reason}</span></span>
          </label>
        );
      })}
      {error && <p id={id} className="text-sm text-danger">{error}</p>}
    </fieldset>
  );
}

function Lines({ cart }: { cart: Cart }) {
  return (
    <ul className="divide-y divide-line">
      {cart.lines.map(({ variantId, product, name, quantity, linePaise, problem }) => (
        <li key={variantId} className="py-3 first:pt-0">
          <p className="flex justify-between gap-4"><span className="min-w-0 break-words">{product.name}, {name} <span className="text-muted">x {quantity}</span></span><strong>{formatPaise(linePaise)}</strong></p>
          {problem && <p className="text-sm font-semibold text-danger">{problem}</p>}
        </li>
      ))}
    </ul>
  );
}

function Payment({ first }: { first: CheckoutPreview }) {
  const { methods, cart, delivery, returnDays } = usePreview(first);
  return (
    <>
      <Panel title="Payment"><Methods methods={methods} /></Panel>
      <Panel title="Your order">
        <div className="space-y-5">
          <Lines cart={cart} />
          <p><TextLink href="/cart">Change your cart</TextLink></p>
          {cart.coupon?.problem && <p className="font-semibold text-danger">Coupon {cart.coupon.code}: {cart.coupon.problem}</p>}
          <Totals totals={cart.totals} couponCode={cart.coupon?.code} />
          {delivery && <p className={delivery.status === "NOT_DELIVERABLE" ? "font-semibold text-danger" : ""}>{deliveryText(delivery)}</p>}
          <p className="text-sm text-muted">You can return damaged, wrong, defective or expired products within {returnDays} days of delivery.</p>
          <input type="hidden" name="expectedTotalPaise" value={cart.totals.totalPaise} />
          <div className="space-y-2">
            <Button type="submit" name="intent" value="update" variant="secondary">Update total</Button>
            <p className="text-sm text-muted">Use this after you change the PIN code or the way to pay.</p>
          </div>
        </div>
      </Panel>
    </>
  );
}

const SaveAddress = ({ contact, chosen }: Pick<CheckoutFormProps, "contact" | "chosen">) => (contact && !chosen ? <FormCheckbox name="saveAddress" label="Save this address for next time" /> : null);

export function CheckoutForm({ preview, idempotencyKey, contact, addresses, chosen }: CheckoutFormProps) {
  return (
    <ActionForm action={placeOrder} submitLabel="Place order" className="space-y-6" noValidate>
      <FormKey value={idempotencyKey} />
      <Panel title="Contact" intro={contact ? <>We send news about your order to <strong className="break-all text-ink">{contact.email}</strong>.</> : <>We send news about your order here. Have an account? <TextLink href="/login?next=/checkout" prefetch={false}>Log in</TextLink> first to use your saved addresses.</>}>
        <div className="space-y-5">
          {contact ? <input type="hidden" name="email" value={contact.email} /> : <FormField label="Email" name="email" type="email" required maxLength={254} autoComplete="email" />}
          <FormField label="Your mobile number" name="phone" type="tel" required autoComplete="tel" defaultValue={contact?.phone} />
        </div>
      </Panel>
      <Panel title="Delivery address">
        <ShippingFields addresses={addresses} chosen={chosen} />
        <SaveAddress contact={contact} chosen={chosen} />
      </Panel>
      <Panel title="Billing address">
        <div className="group space-y-5">
          <FormCheckbox name="billingSame" label="Same as the delivery address" defaultChecked />
          <div className="space-y-5 group-has-[[name=billingSame]:checked]:hidden"><AddressFields kind="billing" /></div>
        </div>
      </Panel>
      <Payment first={preview} />
      <Panel title="Before you order">
        <div className="space-y-5">
          <FormTextArea label="Note for us" name="note" maxLength={500} />
          <FormCheckbox name="acceptTerms" required label={<>I accept the <TextLink href="/policies/terms" target="_blank">terms</TextLink> and the <TextLink href="/policies/privacy-policy" target="_blank">privacy policy</TextLink>.</>} />
        </div>
      </Panel>
    </ActionForm>
  );
}

/** For a business order above the limit: staff answer with a price for this order. */
export function QuoteForm({ preview, idempotencyKey, contact, addresses, chosen }: CheckoutFormProps) {
  return (
    <ActionForm action={askForQuote} submitLabel="Ask for a quote" className="space-y-6" noValidate>
      <FormKey value={idempotencyKey} />
      <Panel title="Delivery address">
        {/* The number in the account is used when the address has none. */}
        <input type="hidden" name="phone" value={contact?.phone ?? ""} />
        <ShippingFields addresses={addresses} chosen={chosen} />
      </Panel>
      <Panel title="Your products" intro="These are your normal prices without GST. The quote will show your price and the delivery charge.">
        <div className="space-y-5">
          <Lines cart={preview.cart} />
          <FormTextArea label="Note for us" name="note" maxLength={500} hint="For example, when you need the products." />
        </div>
      </Panel>
    </ActionForm>
  );
}
