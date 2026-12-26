import { Prisma, type Audience, type Discount } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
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

/** The GST rate of a product (p) on a day, by the same rule as rateOn. */
export const taxRateOn = (day: string) => Prisma.sql`(
  SELECT r.rate_basis_points FROM tax_rates r
  WHERE r.tax_class_id = p.tax_class_id AND r.starts_on <= ${day} AND (r.ends_on IS NULL OR r.ends_on >= ${day})
  ORDER BY r.starts_on DESC LIMIT 1)`;

type Num = bigint | number;
type VariantRow = { id: Num; mrpPaise: Num; wholesaleMinQuantity: Num; wholesaleMultiple: Num; productId: Num; brandId: Num | null; taxRate: Num | null };
type ItemRow = { variantId: Num; minQuantity: Num; pricePaise: Num; defaultFor: string | null; own: Num };

/** The categories of each product, with every category above them. */
async function loadCategories(tx: Transaction, productIds: bigint[]): Promise<Map<bigint, Set<bigint>>> {
  const [rows, categories] = await Promise.all([
    tx.productCategory.findMany({ where: { productId: { in: productIds } } }),
    tx.category.findMany({ select: { id: true, parentId: true } }),
  ]);
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  const result = new Map(productIds.map((id) => [id, new Set<bigint>()]));
  for (const { productId, categoryId } of rows) {
    const all = result.get(productId)!;
    for (let id: bigint | null | undefined = categoryId; id && !all.has(id); id = parents.get(id)) all.add(id);
  }
  return result;
}

/**
 * Works out what a buyer pays for each variant. The only source of prices in the system:
 * amounts from a browser are never used. A variant without a price is left out.
 */
export async function loadPrices(tx: Transaction, buyer: Buyer, variantIds: bigint[], now = new Date()): Promise<Map<bigint, VariantPrice>> {
  if (!variantIds.length) return new Map();
  const audience: Audience[] = ["ALL", buyer.business ? "BUSINESS" : "RETAIL"];
  const ids = Prisma.join(variantIds);
  // Plain SQL, because this runs for every product page and Prisma would ask nine questions instead of three.
  const [variants, items, discounts] = await Promise.all([
    tx.$queryRaw<VariantRow[]>`
      SELECT v.id, v.mrp_paise AS mrpPaise, v.wholesale_min_quantity AS wholesaleMinQuantity, v.wholesale_multiple AS wholesaleMultiple,
        p.id AS productId, p.brand_id AS brandId, ${taxRateOn(toDay(indiaDate(now)))} AS taxRate
      FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${ids})`,
    tx.$queryRaw<ItemRow[]>`
      SELECT i.variant_id AS variantId, i.min_quantity AS minQuantity, i.price_paise AS pricePaise, l.default_for AS defaultFor, o.id IS NOT NULL AS own
      FROM price_list_items i JOIN price_lists l ON l.id = i.price_list_id LEFT JOIN organisations o ON o.id = ${buyer.business?.id ?? 0n} AND o.price_list_id = l.id
      WHERE i.variant_id IN (${ids}) AND (l.default_for IS NOT NULL OR o.id IS NOT NULL) ORDER BY i.min_quantity`,
    tx.discount.findMany({ where: { audience: { in: audience }, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }),
  ]);
  const categoriesOf = discounts.some(({ categoryId }) => categoryId !== null) ? await loadCategories(tx, variants.map(({ productId }) => BigInt(productId))) : null;
  const result = new Map<bigint, VariantPrice>();

  for (const variant of variants) {
    const [id, productId, brandId] = [BigInt(variant.id), BigInt(variant.productId), variant.brandId === null ? null : BigInt(variant.brandId)];
    const taxRateBasisPoints = variant.taxRate === null ? null : Number(variant.taxRate);
    const itemsOf = (matches: (item: ItemRow) => boolean) =>
      items.filter((item) => BigInt(item.variantId) === id && matches(item)).map(({ minQuantity, pricePaise }) => ({ minQuantity: Number(minQuantity), pricePaise: Number(pricePaise) }));
    const retail = itemsOf(({ defaultFor }) => defaultFor === "RETAIL");
    let breaks = retail;
    if (buyer.business) {
      breaks = itemsOf(({ own }) => Boolean(Number(own)));
      if (!breaks.length) breaks = itemsOf(({ defaultFor }) => defaultFor === "WHOLESALE");
      // No wholesale price: the retail price, shown without GST like every business price (A-014).
      if (!breaks.length) breaks = retail.map((item) => ({ ...item, pricePaise: withoutTax(item.pricePaise, taxRateBasisPoints ?? 0) }));
    }
    if (!breaks.length) continue;

    const applicable = discounts.filter(
      (discount) =>
        (discount.productId === null || discount.productId === productId) &&
        (discount.brandId === null || discount.brandId === brandId) &&
        (discount.categoryId === null || categoriesOf?.get(productId)?.has(discount.categoryId)),
    );
    result.set(id, {
      mrpPaise: Number(variant.mrpPaise),
      taxIncluded: !buyer.business,
      taxRateBasisPoints,
      minQuantity: buyer.business ? Number(variant.wholesaleMinQuantity) : 1,
      multiple: buyer.business ? Number(variant.wholesaleMultiple) : 1,
      // Discounts do not add up. The buyer gets the best one.
      breaks: breaks.map(({ minQuantity, pricePaise }) => ({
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
