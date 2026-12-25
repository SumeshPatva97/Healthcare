import type { Audience, Discount } from "../../generated/prisma/client.js";
import { indiaDate } from "../../lib/dates.js";
import type { Transaction } from "../../lib/services.js";

type RateRow = { rateBasisPoints: number; startsOn: Date; endsOn: Date | null };

/** The GST rate on a day, or null when none has been set. */
export function rateOn(rates: RateRow[], day: Date): number | null {
  const row = rates.filter(({ startsOn, endsOn }) => startsOn <= day && (!endsOn || endsOn >= day)).sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime())[0];
  return row?.rateBasisPoints ?? null;
}

export const withoutTax = (inclusive: number, basisPoints: number) => Math.round((inclusive * 10_000) / (10_000 + basisPoints));

type DiscountRule = Pick<Discount, "kind" | "value">;
export const applyDiscount = (price: number, { kind, value }: DiscountRule) =>
  Math.max(1, kind === "PERCENT" ? price - Math.floor((price * value) / 10_000) : price - value);

export type PriceBreak = { minQuantity: number; pricePaise: number; beforeDiscountPaise: number };
export type VariantPrice = {
  mrpPaise: number;
  /** Retail prices include GST and business prices do not (D-030). */
  taxIncluded: boolean;
  taxRateBasisPoints: number | null;
  minQuantity: number;
  multiple: number;
  breaks: PriceBreak[];
};

/** The highest quantity break that applies. */
export const breakFor = ({ breaks }: VariantPrice, quantity: number): PriceBreak | null => breaks.findLast(({ minQuantity }) => minQuantity <= quantity) ?? null;

/** Says why a quantity cannot be ordered, or null when it can. */
export function quantityProblem({ minQuantity, multiple }: VariantPrice, quantity: number): string | null {
  if (quantity < minQuantity) return `The smallest order for this product is ${minQuantity} units.`;
  if (quantity % multiple !== 0) return `This product is sold in multiples of ${multiple} units.`;
  return null;
}

export type Buyer = { business: { id: bigint } | null };

/**
 * Works out what a buyer pays for each variant. The only source of prices in the system:
 * amounts from a browser are never used. A variant without a price is left out.
 */
export async function loadPrices(tx: Transaction, buyer: Buyer, variantIds: bigint[], now = new Date()): Promise<Map<bigint, VariantPrice>> {
  if (!variantIds.length) return new Map();
  const audience: Audience[] = ["ALL", buyer.business ? "BUSINESS" : "RETAIL"];
  const [variants, defaults, assigned, discounts, categories] = await Promise.all([
    tx.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { prices: { orderBy: { minQuantity: "asc" } }, product: { include: { categories: true, taxClass: { include: { rates: true } } } } },
    }),
    tx.priceList.findMany({ where: { defaultFor: { not: null } } }),
    buyer.business ? tx.organisation.findUnique({ where: { id: buyer.business.id }, select: { priceListId: true } }) : null,
    tx.discount.findMany({ where: { audience: { in: audience }, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }),
    tx.category.findMany({ select: { id: true, parentId: true } }),
  ]);
  const retail = defaults.find(({ defaultFor }) => defaultFor === "RETAIL")?.id;
  const wholesale = defaults.find(({ defaultFor }) => defaultFor === "WHOLESALE")?.id;
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  const today = indiaDate(now);
  const result = new Map<bigint, VariantPrice>();

  for (const variant of variants) {
    const { product } = variant;
    const taxRateBasisPoints = rateOn(product.taxClass?.rates ?? [], today);
    const itemsOf = (list: bigint | null | undefined) => variant.prices.filter(({ priceListId }) => priceListId === list);
    let items: { minQuantity: number; pricePaise: number }[] = [];
    if (buyer.business) {
      items = itemsOf(assigned?.priceListId);
      if (!items.length) items = itemsOf(wholesale);
      // No wholesale price: the retail price, shown without GST like every business price (A-014).
      if (!items.length) items = itemsOf(retail).map((item) => ({ ...item, pricePaise: withoutTax(item.pricePaise, taxRateBasisPoints ?? 0) }));
    } else items = itemsOf(retail);
    if (!items.length) continue;

    const inCategories = new Set<bigint>();
    for (const { categoryId } of product.categories) {
      for (let id: bigint | null | undefined = categoryId; id && !inCategories.has(id); id = parents.get(id)) inCategories.add(id);
    }
    const applicable = discounts.filter(
      ({ productId, brandId, categoryId }) =>
        (productId === null || productId === product.id) && (brandId === null || brandId === product.brandId) && (categoryId === null || inCategories.has(categoryId)),
    );
    result.set(variant.id, {
      mrpPaise: variant.mrpPaise,
      taxIncluded: !buyer.business,
      taxRateBasisPoints,
      minQuantity: buyer.business ? variant.wholesaleMinQuantity : 1,
      multiple: buyer.business ? variant.wholesaleMultiple : 1,
      // Discounts do not add up. The buyer gets the best one.
      breaks: items.map(({ minQuantity, pricePaise }) => ({
        minQuantity,
        pricePaise: Math.min(pricePaise, ...applicable.map((discount) => applyDiscount(pricePaise, discount))),
        beforeDiscountPaise: pricePaise,
      })),
    });
  }
  return result;
}

/** Stops price, MRP and batch changes for one variant from passing each other. Call it first. */
export const lockVariant = (tx: Transaction, id: bigint) => tx.$queryRaw`SELECT id FROM product_variants WHERE id = ${id} FOR UPDATE`;

/** The lowest MRP a customer could receive: the variant's own, and that of every batch still being sold. */
export async function lowestMrp(tx: Transaction, variantId: bigint, variantMrpPaise: number): Promise<number> {
  const { _min } = await tx.batch.aggregate({
    where: { variantId, status: { not: "RECALLED" }, sellUntil: { gte: indiaDate() }, levels: { some: { onHand: { gt: 0 } } } },
    _min: { mrpPaise: true },
  });
  return Math.min(variantMrpPaise, _min.mrpPaise ?? variantMrpPaise);
}

/** The highest price in any retail list, which no MRP may fall below. */
export async function highestRetailPrice(tx: Transaction, variantId: bigint): Promise<number> {
  const { _max } = await tx.priceListItem.aggregate({ where: { variantId, priceList: { kind: "RETAIL" } }, _max: { pricePaise: true } });
  return _max.pricePaise ?? 0;
}
