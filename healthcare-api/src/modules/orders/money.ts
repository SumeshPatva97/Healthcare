import { withoutTax } from "../pricing/prices.js";

// Every amount on an order, invoice and credit note comes from this file. All amounts are whole paise.

export type Taxed = { taxablePaise: number; taxPaise: number; totalPaise: number };

/** GST on an amount. Always an even number of paise, so CGST and SGST are equal halves. */
export function taxOn(amountPaise: number, rate: number, taxIncluded: boolean): Taxed {
  const exact = taxIncluded ? amountPaise - withoutTax(amountPaise, rate) : (amountPaise * rate) / 10_000;
  const taxPaise = Math.min(2 * Math.round(exact / 2), taxIncluded ? amountPaise : Infinity);
  const taxablePaise = taxIncluded ? amountPaise - taxPaise : amountPaise;
  return { taxablePaise, taxPaise, totalPaise: taxablePaise + taxPaise };
}

/** Divides an amount in proportion to the weights. The parts always add up, and none is larger than its weight when the total is not. */
export function shareOut(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (sum === 0) return weights.map(() => 0);
  const parts = weights.map((weight, index) => {
    const exact = BigInt(amount) * BigInt(weight);
    return { index, part: Number(exact / BigInt(sum)), rest: Number(exact % BigInt(sum)) };
  });
  let missing = amount - parts.reduce((total, { part }) => total + part, 0);
  for (const row of parts.toSorted((a, b) => b.rest - a.rest || a.index - b.index)) {
    if (missing-- <= 0) break;
    row.part += 1;
  }
  return parts.map(({ part }) => part);
}

export type SplitTax = { cgstPaise: number; sgstPaise: number; igstPaise: number };
export const splitTax = (taxPaise: number, interState: boolean): SplitTax =>
  interState ? { cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise } : { cgstPaise: taxPaise / 2, sgstPaise: taxPaise / 2, igstPaise: 0 };

export type OrderLine = { unitPricePaise: number; quantity: number; taxRate: number };
type Input<L extends OrderLine> = { lines: L[]; couponPaise: number; shippingPaise: number; taxIncluded: boolean };

/** Adds up an order. The coupon is divided over the items, so a returned item gives back what was really paid for it. */
export function addUp<L extends OrderLine>({ lines, couponPaise, shippingPaise, taxIncluded }: Input<L>) {
  const amounts = lines.map(({ unitPricePaise, quantity }) => unitPricePaise * quantity);
  const shares = shareOut(couponPaise, amounts);
  const items = lines.map((line, index) => ({ ...line, couponPaise: shares[index]!, ...taxOn(amounts[index]! - shares[index]!, line.taxRate, taxIncluded) }));
  // Delivery belongs to the goods, so it takes their highest rate (A-045).
  const shippingTaxRate = Math.max(0, ...lines.map(({ taxRate }) => taxRate));
  const shipping = taxOn(shippingPaise, shippingTaxRate, taxIncluded);
  return {
    items,
    shipping,
    shippingTaxRate,
    subtotalPaise: amounts.reduce((sum, amount) => sum + amount, 0),
    taxPaise: items.reduce((sum, { taxPaise }) => sum + taxPaise, shipping.taxPaise),
    totalPaise: items.reduce((sum, { totalPaise }) => sum + totalPaise, shipping.totalPaise),
  };
}

type ShippingRules = { retailShippingPaise: number; freeShippingFromPaise: number; businessShippingBasePaise: number; businessShippingPerKgPaise: number };
export function shippingFor(rules: ShippingRules, { business, goodsPaise, weightGrams }: { business: boolean; goodsPaise: number; weightGrams: number }): number {
  if (!business) return goodsPaise >= rules.freeShippingFromPaise ? 0 : rules.retailShippingPaise;
  return rules.businessShippingBasePaise + Math.max(0, Math.ceil(weightGrams / 1000) - 1) * rules.businessShippingPerKgPaise;
}

/** What a number of units of an item cost, coupon and GST included. All units together give exactly the item's total. */
export const valueOfUnits = ({ totalPaise, quantity }: { totalPaise: number; quantity: number }, from: number, units: number) =>
  Math.floor((totalPaise * (from + units)) / quantity) - Math.floor((totalPaise * from) / quantity);

export const inRupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
