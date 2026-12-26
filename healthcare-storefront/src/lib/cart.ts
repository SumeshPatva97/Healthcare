import type { components } from "./api/schema";

type Schemas = components["schemas"];
export type Cart = Schemas["Cart"];
export type CartLine = Schemas["CartLine"];

/** The smallest quantity that follows both rules. Counting up from it in steps keeps following them. */
export const quantityRules = ({ minQuantity, multiple }: { minQuantity: number; multiple: number }) => ({ min: Math.ceil(minQuantity / multiple) * multiple, step: multiple });

/** What is still missing for free delivery, or 0. */
export function missingForFreeDelivery({ freeShippingFromPaise, totals: { subtotalPaise, couponPaise, shippingPaise } }: Pick<Cart, "freeShippingFromPaise" | "totals">): number {
  if (freeShippingFromPaise === null || shippingPaise === 0) return 0;
  return Math.max(0, freeShippingFromPaise - (subtotalPaise - couponPaise));
}
