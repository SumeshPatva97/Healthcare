import { ShoppingCart } from "lucide-react";
import { Suspense } from "react";
import { countUnits } from "@/lib/cart-data";
import { CartDrawer } from "./cart-drawer";

async function Units() {
  const count = await countUnits();
  if (!count) return null;
  return <span className="rounded-full bg-pop px-2 text-sm font-semibold text-on-pop">{count}<span className="sr-only"> {count === 1 ? "unit" : "units"}</span></span>;
}

/** The page does not wait for the number. */
export function CartLink() {
  return (
    <CartDrawer className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold hover:bg-raised">
      <ShoppingCart aria-hidden className="size-5" />
      <span className="sr-only sm:not-sr-only">Cart</span>
      <Suspense><Units /></Suspense>
    </CartDrawer>
  );
}
