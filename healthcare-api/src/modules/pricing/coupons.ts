import type { Coupon } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import type { Buyer } from "./prices.js";

type Use = { code: string; customerKey: string; buyer: Buyer; subtotalPaise: number; now?: Date };

const refuse = (message: string) => new AppError("CONFLICT", message);

export function couponSaving(coupon: Pick<Coupon, "kind" | "value" | "maxDiscountPaise">, subtotalPaise: number): number {
  const saving = coupon.kind === "PERCENT" ? Math.floor((subtotalPaise * coupon.value) / 10_000) : coupon.value;
  return Math.min(saving, subtotalPaise, coupon.maxDiscountPaise ?? Infinity);
}

/** Checks a coupon and returns the saving in paise. Nothing is used up. */
export async function checkCoupon(tx: Transaction, { code, customerKey, buyer, subtotalPaise, now = new Date() }: Use) {
  const coupon = await tx.coupon.findUnique({ where: { code } });
  const audience = buyer.business ? "BUSINESS" : "RETAIL";
  // One answer for unknown, early and not-for-you, so codes cannot be discovered.
  if (!coupon || coupon.startsAt > now || (coupon.audience !== "ALL" && coupon.audience !== audience)) throw refuse("This coupon code is not valid.");
  if (coupon.endsAt && coupon.endsAt <= now) throw refuse("This coupon has ended.");
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) throw refuse("This coupon has been used up.");
  if (subtotalPaise < coupon.minOrderPaise) throw refuse(`This coupon needs an order of at least ₹${(coupon.minOrderPaise / 100).toLocaleString("en-IN")}.`);
  if (coupon.perCustomerLimit !== null && (await tx.couponRedemption.count({ where: { couponId: coupon.id, customerKey } })) >= coupon.perCustomerLimit) {
    throw refuse("You have already used this coupon.");
  }
  return { coupon, savingPaise: couponSaving(coupon, subtotalPaise) };
}

/** Uses a coupon for an order. The coupon is locked first, so a limit holds however many people try at once. */
export async function redeemCoupon(tx: Transaction, use: Use & { reference: string }): Promise<number> {
  await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${use.code} FOR UPDATE`;
  const { coupon, savingPaise } = await checkCoupon(tx, use);
  await tx.couponRedemption.create({ data: { couponId: coupon.id, customerKey: use.customerKey, reference: use.reference } });
  await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
  return savingPaise;
}

/** Gives a use back when its order is cancelled or was never paid. */
export async function releaseCoupon(tx: Transaction, reference: string): Promise<void> {
  const [use] = await tx.couponRedemption.findMany({ where: { reference }, take: 1 });
  if (!use) return;
  await tx.$queryRaw`SELECT id FROM coupons WHERE id = ${use.couponId} FOR UPDATE`;
  const { count } = await tx.couponRedemption.deleteMany({ where: { id: use.id } });
  if (count) await tx.coupon.update({ where: { id: use.couponId }, data: { usedCount: { decrement: 1 } } });
}
