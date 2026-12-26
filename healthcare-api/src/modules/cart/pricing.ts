import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { sha256 } from "../../lib/crypto.js";
import type { Transaction } from "../../lib/services.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { addUp, shippingFor } from "../orders/money.js";
import { checkCoupon } from "../pricing/coupons.js";
import { breakFor, loadPrices, quantityProblem, type Buyer } from "../pricing/prices.js";
import { readSetting } from "../settings/settings.js";
import { sellableUnits } from "../stock/stock.js";

export type CartLine = { variantId: bigint; quantity: number };
export const buyerOf = (customer: CustomerPrincipal | null): Buyer => ({ business: customer?.business ?? null });

/** Whom a coupon's per-person limit counts. A guest is known by phone number, which is only saved as a hash. */
export const couponKey = (customer: { publicId: string } | null, phone: string | null) => customer?.publicId ?? (phone ? sha256(`guest:${phone}`) : "guest");

const variantInclude = { product: { include: { taxClass: true, media: { include: { asset: true }, orderBy: { position: "asc" }, take: 1 } } } } satisfies Prisma.ProductVariantInclude;
type Variant = Prisma.ProductVariantGetPayload<{ include: typeof variantInclude }>;

type PriceInput = {
  buyer: Buyer;
  lines: CartLine[];
  couponCode?: string | null;
  customerKey?: string;
  /** Agreed in an accepted quote. Replaces the price list, the discounts and the delivery rule. */
  agreed?: { prices: Map<bigint, number>; shippingPaise: number };
};

export type PricedLine = {
  variant: Variant;
  quantity: number;
  unitPricePaise: number;
  beforeDiscountPaise: number;
  taxRate: number;
  minQuantity: number;
  multiple: number;
  /** Units that can be sold now. */
  available: number;
  /** Why this line cannot be ordered as it is, in words for the buyer. */
  problem: string | null;
};

/** Prices a cart, checkout or quote from the database. Nothing from the browser is used except variants and quantities. */
export async function priceLines(tx: Transaction, { buyer, lines, couponCode = null, customerKey = "guest", agreed }: PriceInput) {
  const ids = lines.map(({ variantId }) => variantId);
  const [variants, prices, units, rules] = await Promise.all([
    tx.productVariant.findMany({ where: { id: { in: ids } }, include: variantInclude }),
    loadPrices(tx, buyer, ids),
    sellableUnits(tx, ids),
    readSetting(tx, "checkout"),
  ]);
  const byId = new Map(variants.map((variant) => [variant.id, variant]));

  const priced = lines.flatMap(({ variantId, quantity }): PricedLine[] => {
    const variant = byId.get(variantId);
    if (!variant) return [];
    const price = prices.get(variantId);
    const available = Math.max(0, units.get(variantId) ?? 0);
    const step = price && breakFor(price, Math.max(quantity, price.breaks[0]?.minQuantity ?? 1));
    const agreedPrice = agreed?.prices.get(variantId);
    const taxRate = price?.taxRateBasisPoints ?? null;
    const onSale = variant.archivedAt === null && variant.product.status === "PUBLISHED" && taxRate !== null && variant.product.taxClass !== null && step;
    let problem: string | null = null;
    if (!onSale) problem = "This product is not available right now. Remove it to continue.";
    else if (available === 0) problem = "This product is out of stock. Remove it to continue.";
    else if (!agreed && quantityProblem(price!, quantity)) problem = quantityProblem(price!, quantity);
    else if (quantity > available) problem = available === 1 ? "Only 1 unit is left. Lower the quantity." : `Only ${available} units are left. Lower the quantity.`;
    return [{
      variant,
      quantity,
      unitPricePaise: agreedPrice ?? step?.pricePaise ?? 0,
      beforeDiscountPaise: agreedPrice ?? step?.beforeDiscountPaise ?? 0,
      taxRate: taxRate ?? 0,
      minQuantity: price?.minQuantity ?? 1,
      multiple: price?.multiple ?? 1,
      available,
      problem,
    }];
  });

  // A product that can no longer be bought does not count towards the total.
  const counted = priced.filter(({ unitPricePaise }) => unitPricePaise > 0);
  const subtotalPaise = counted.reduce((sum, { unitPricePaise, quantity }) => sum + unitPricePaise * quantity, 0);

  let coupon: { code: string; savingPaise: number; problem: string | null } | null = null;
  if (couponCode && !agreed) {
    try {
      const { savingPaise } = await checkCoupon(tx, { code: couponCode, customerKey, buyer, subtotalPaise });
      coupon = { code: couponCode, savingPaise, problem: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      coupon = { code: couponCode, savingPaise: 0, problem: error.message };
    }
  }
  const couponPaise = coupon?.savingPaise ?? 0;
  const business = buyer.business !== null;
  const weightGrams = counted.reduce((sum, { variant, quantity }) => sum + variant.weightGrams * quantity, 0);
  const shippingPaise = counted.length ? (agreed?.shippingPaise ?? shippingFor(rules, { business, goodsPaise: subtotalPaise - couponPaise, weightGrams })) : 0;
  const totals = addUp({ lines: counted, couponPaise, shippingPaise, taxIncluded: !business });
  return {
    ...totals,
    lines: priced,
    coupon,
    couponPaise,
    shippingPaise,
    taxIncluded: !business,
    weightGrams,
    rules,
    needsQuote: business && !agreed && subtotalPaise > rules.quoteAbovePaise,
  };
}
export type Priced = Awaited<ReturnType<typeof priceLines>>;
