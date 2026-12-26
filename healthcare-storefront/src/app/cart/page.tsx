import type { Metadata } from "next";
import { Art } from "@/components/art";
import { CartLines } from "@/components/cart/cart-lines";
import { LinkButton } from "@/components/link-button";
import { Totals } from "@/components/orders/totals";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { missingForFreeDelivery, type Cart } from "@/lib/cart";
import { loadCart } from "@/lib/cart-data";
import { formatPaise } from "@/lib/money";
import { applyCoupon, removeCoupon } from "./actions";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

function Coupon({ coupon }: { coupon: Cart["coupon"] }) {
  if (!coupon) {
    return (
      <ActionForm action={applyCoupon} submitLabel="Use coupon" variant="secondary" className="space-y-3">
        <FormField label="Coupon code" name="coupon" maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </ActionForm>
    );
  }
  return (
    <div className="space-y-2">
      <p>Coupon <strong className="break-all">{coupon.code}</strong></p>
      {coupon.problem && <p className="font-semibold text-danger">{coupon.problem}</p>}
      <ActionForm action={removeCoupon} submitLabel="Remove coupon" variant="secondary" className="space-y-2" />
    </div>
  );
}

export default async function CartPage() {
  const cart = await loadCart();
  const { lines, coupon, totals, needsQuote, ready } = cart;
  if (!lines.length) {
    return (
      <div className="space-y-3">
        <Art name="bowl" className="w-40" />
        <h1 className="headline text-4xl sm:text-6xl">Your cart</h1>
        <p className="text-muted">Your cart is empty.</p>
        <p><TextLink href="/products">See all products</TextLink></p>
        <p className="text-muted">Looking for something you ordered? <TextLink href="/orders">Find your order</TextLink></p>
      </div>
    );
  }
  const missing = missingForFreeDelivery(cart);
  return (
    <div className="space-y-6">
      <h1 className="headline text-4xl">Your cart</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <CartLines lines={lines} taxIncluded={totals.taxIncluded} />
        <Panel title="Summary">
          <div className="space-y-5">
            <Totals totals={totals} couponCode={coupon?.code} />
            {missing > 0 && <p>Add {formatPaise(missing)} more for free delivery.</p>}
            <Coupon coupon={coupon} />
            {needsQuote && <p className="text-muted">For an order of this size we make you a quote with your price and delivery.</p>}
            {ready || needsQuote ? <LinkButton href="/checkout">{needsQuote ? "Ask for a quote" : "Checkout"}</LinkButton> : <p className="font-semibold">Correct the problems shown in your cart to continue.</p>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
