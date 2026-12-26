"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import { peekCart } from "@/app/cart/actions";
import { ProductImage } from "@/components/catalogue/product-image";
import { LinkButton } from "@/components/link-button";
import { GlassDrawer } from "@/components/ui/dialog";
import type { Cart } from "@/lib/cart";
import { formatPaise } from "@/lib/money";

function Contents({ cart }: { cart: Cart | "loading" | "failed" }) {
  if (cart === "loading") return <p role="status" className="text-muted">Opening your cart</p>;
  if (cart === "failed") return <div className="space-y-4"><p role="status">Your cart could not be shown here.</p><LinkButton href="/cart">Open the cart page</LinkButton></div>;
  const { lines, totals, ready, needsQuote } = cart;
  if (!lines.length) return <div className="space-y-4"><p className="text-muted">Your cart is empty.</p><LinkButton href="/products">See all products</LinkButton></div>;
  return (
    <div className="flex min-h-full flex-col gap-5">
      <ul className="divide-y divide-line">
        {lines.map(({ variantId, sku, product, name, image, quantity, linePaise, unitPricePaise, problem }) => (
          <li key={variantId} className="flex gap-4 py-4 first:pt-0">
            <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-raised">{image && <ProductImage image={image} alt="" />}</div>
            <div className="min-w-0">
              <Link href={`/products/${product.slug}?variant=${encodeURIComponent(sku)}`} className="font-bold break-words hover:underline">{product.name}</Link>
              <p className="text-sm text-muted">{name}, quantity {quantity}</p>
              {unitPricePaise > 0 && <p className="font-semibold">{formatPaise(linePaise)}</p>}
              {problem && <p className="text-sm font-semibold text-danger">{problem}</p>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-auto space-y-4 border-t border-line pt-4">
        <p className="flex justify-between gap-4 text-lg"><span>Products{!totals.taxIncluded && " (without GST)"}</span><strong>{formatPaise(totals.subtotalPaise)}</strong></p>
        <p className="text-sm text-muted">Coupons and delivery are worked out in your cart.</p>
        <div className="grid gap-3">
          {(ready || needsQuote) && <LinkButton href="/checkout">{needsQuote ? "Ask for a quote" : "Checkout"}</LinkButton>}
          <LinkButton href="/cart" variant="secondary">View or change your cart</LinkButton>
        </div>
      </div>
    </div>
  );
}

/** The link to the cart. A plain press opens it beside the page. Without JavaScript, or in a new tab, it is a normal link. */
export function CartDrawer({ children, className }: { children: ReactNode; className: string }) {
  const path = usePathname();
  const [cart, setCart] = useState<Cart | "loading" | "failed" | null>(null);
  const [open, setOpen] = useState(false);
  const show = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || path === "/cart" || path?.startsWith("/checkout")) return;
    event.preventDefault();
    setOpen(true);
    // The last known cart stays while the new one is on its way.
    setCart((known) => (known && known !== "failed" ? known : "loading"));
    peekCart().then((answer) => setCart(answer ?? "failed"), () => setCart("failed"));
  };
  return (
    <>
      <Link href="/cart" onClick={show} className={className}>{children}</Link>
      <GlassDrawer open={open} onClose={() => setOpen(false)} title="Your cart"><Contents cart={cart ?? "loading"} /></GlassDrawer>
    </>
  );
}
