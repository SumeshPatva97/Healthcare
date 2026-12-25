import { addDays, daysBetween } from "../../lib/dates.js";
import type { Transaction } from "../../lib/services.js";
import { readSetting } from "../settings/settings.js";

export type ShelfRule = { percent: number; days: number };

/** The last day a batch may be sold: whichever of the two limits is reached first (INV-4). */
export function sellUntil(manufacturedOn: Date, expiresOn: Date, { percent, days }: ShelfRule): Date {
  const life = daysBetween(manufacturedOn, expiresOn);
  return addDays(expiresOn, -Math.max(Math.ceil((life * percent) / 100), days));
}

type CategoryRow = { id: bigint; parentId: bigint | null; minShelfPercent: number | null; minShelfDays: number | null };

/** A category without its own limits uses its parent's, then the general setting. With several categories the strictest limits win. */
export function createShelfRules(categories: CategoryRow[], general: ShelfRule) {
  const byId = new Map(categories.map((row) => [row.id, row]));
  const own = (start: bigint, field: "minShelfPercent" | "minShelfDays"): number | null => {
    for (let row = byId.get(start); row; row = row.parentId === null ? undefined : byId.get(row.parentId)) {
      if (row[field] !== null) return row[field];
    }
    return null;
  };
  const strictest = (ids: bigint[], field: "minShelfPercent" | "minShelfDays", fallback: number) => {
    const values = ids.map((id) => own(id, field)).filter((value) => value !== null);
    return values.length ? Math.max(...values) : fallback;
  };
  return (categoryIds: bigint[]): ShelfRule => ({
    percent: strictest(categoryIds, "minShelfPercent", general.percent),
    days: strictest(categoryIds, "minShelfDays", general.days),
  });
}

export async function loadShelfRules(tx: Transaction) {
  const [categories, setting] = await Promise.all([
    tx.category.findMany({ select: { id: true, parentId: true, minShelfPercent: true, minShelfDays: true } }),
    readSetting(tx, "stock"),
  ]);
  return createShelfRules(categories, { percent: setting.minShelfPercent, days: setting.minShelfDays });
}

/** Call after a change to the general limits, a category's limits or place, or a product's categories. */
export async function refreshSellUntil(tx: Transaction, productId?: bigint): Promise<number> {
  const ruleFor = await loadShelfRules(tx);
  const batches = await tx.batch.findMany({
    where: { ...(productId !== undefined && { variant: { productId } }) },
    select: { id: true, manufacturedOn: true, expiresOn: true, sellUntil: true, variant: { select: { product: { select: { categories: true } } } } },
  });
  let changed = 0;
  for (const batch of batches) {
    const rule = ruleFor(batch.variant.product.categories.map(({ categoryId }) => categoryId));
    const next = sellUntil(batch.manufacturedOn, batch.expiresOn, rule);
    if (next.getTime() === batch.sellUntil.getTime()) continue;
    await tx.batch.update({ where: { id: batch.id }, data: { sellUntil: next } });
    changed++;
  }
  return changed;
}
