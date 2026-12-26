import { randomDigits, type Keys } from "../../lib/crypto.js";
import type { Order, PaymentMethod } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { PaymentWindow } from "../../lib/payments.js";
import type { Services, Transaction } from "../../lib/services.js";
import { buyerOf, couponKey, priceLines, type CartLine, type Priced } from "../cart/pricing.js";
import type { PostalAddress } from "../customers/address.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { notify } from "../notifications/notify.js";
import { redeemCoupon } from "../pricing/coupons.js";
import { readSetting } from "../settings/settings.js";
import { reserveStock } from "../stock/stock.js";
import { documentNumber } from "./holder.js";
import { addHistory } from "./lifecycle.js";
import { inRupees } from "./money.js";

/** Which ways to pay fit this order, with the reason when one does not. */
export function paymentMethods({ rules, totalPaise }: Pick<Priced, "rules" | "totalPaise">, business: boolean): { method: PaymentMethod; allowed: boolean; reason: string | null }[] {
  if (business) return [{ method: "ONLINE", allowed: true, reason: null }, { method: "BANK_TRANSFER", allowed: true, reason: null }];
  const reason = !rules.codEnabled ? "Cash on delivery is not available right now." : totalPaise > rules.codLimitPaise ? `Cash on delivery is available up to ${inRupees(rules.codLimitPaise)}.` : null;
  return [{ method: "ONLINE", allowed: true, reason: null }, { method: "COD", allowed: reason === null, reason }];
}

export type NewOrder = {
  /** The public ID it will have. */
  id: string;
  customer: CustomerPrincipal | null;
  buyer: { email: string; phone: string };
  lines: CartLine[];
  couponCode: string | null;
  /** Agreed in an accepted quote. Prices and delivery are without GST. */
  agreed?: { prices: Map<bigint, number>; shippingPaise: number; quoteId: bigint };
  shipping: PostalAddress;
  billing: PostalAddress;
  paymentMethod: PaymentMethod;
  note: string | null;
  /** What the buyer saw. Only compared, never used as an amount. */
  expectedTotalPaise: number | null;
};

/**
 * The only way an order is created. Works out every price again, uses the coupon, holds the stock and saves copies of everything
 * an invoice needs. Call it inside busyTransaction: all of it happens or none of it.
 */
export async function createOrder(tx: Transaction, input: NewOrder): Promise<Order> {
  const { id, customer, buyer, lines, couponCode, agreed, shipping, billing, paymentMethod, note, expectedTotalPaise } = input;
  if (!lines.length) throw new AppError("CONFLICT", "Your cart is empty.");
  const customerKey = couponKey(customer, buyer.phone);
  const priced = await priceLines(tx, { buyer: buyerOf(customer), lines, couponCode, customerKey, ...(agreed && { agreed }) });
  const problem = priced.lines.find((line) => line.problem);
  if (priced.lines.length !== lines.length) throw new AppError("CONFLICT", "A product in your cart is no longer sold. Check your cart and try again.");
  if (problem) throw new AppError("CONFLICT", `${problem.variant.product.name}: ${problem.problem}`);
  if (priced.coupon?.problem) throw new AppError("CONFLICT", priced.coupon.problem);
  if (priced.needsQuote) throw new AppError("CONFLICT", `Orders above ${inRupees(priced.rules.quoteAbovePaise)} need a quote. Ask for one from your cart.`);
  const method = paymentMethods(priced, customer?.business != null).find((row) => row.method === paymentMethod);
  if (!method?.allowed) throw new AppError("CONFLICT", method?.reason ?? "This way to pay is not available for this order.");
  if (expectedTotalPaise !== null && expectedTotalPaise !== priced.totalPaise) {
    throw new AppError("CONFLICT", `The total has changed to ${inRupees(priced.totalPaise)}. Check your order and place it again.`);
  }
  if (priced.totalPaise < 100) throw new AppError("CONFLICT", `The smallest order is ${inRupees(100)}.`);

  if (couponCode && priced.coupon) await redeemCoupon(tx, { code: couponCode, customerKey, buyer: buyerOf(customer), subtotalPaise: priced.subtotalPaise, reference: id });
  const minutes = paymentMethod === "BANK_TRANSFER" ? priced.rules.bankTransferDays * 24 * 60 : (await readSetting(tx, "stock")).reservationMinutes;
  const reservedUntil = new Date(Date.now() + minutes * 60_000);
  await reserveStock(tx, { reference: id, items: lines, expiresAt: reservedUntil });

  const business = customer?.business ? await tx.organisation.findUniqueOrThrow({ where: { id: customer.business.id } }) : null;
  const order = await tx.order.create({
    data: {
      publicId: id,
      number: documentNumber("HE"),
      customerId: customer?.id ?? null,
      organisationId: business?.id ?? null,
      quoteId: agreed?.quoteId ?? null,
      // The person who looks after the business also gets its orders.
      assignedStaffId: business?.assignedStaffId ?? null,
      paymentMethod,
      ...buyer,
      gstin: business?.gstin ?? null,
      businessName: business?.legalName ?? null,
      placeOfSupply: shipping.stateCode,
      taxIncluded: priced.taxIncluded,
      subtotalPaise: priced.subtotalPaise,
      couponCode: priced.couponPaise ? couponCode : null,
      couponPaise: priced.couponPaise,
      shippingPaise: priced.shippingPaise,
      shippingTaxRate: priced.shippingTaxRate,
      taxPaise: priced.taxPaise,
      totalPaise: priced.totalPaise,
      buyerNote: note,
      reservationRef: id,
      reservedUntil,
      items: {
        create: priced.items.map(({ variant, quantity, unitPricePaise, couponPaise, taxRate, taxablePaise, taxPaise, totalPaise }) => ({
          variantId: variant.id, productName: variant.product.name, variantName: variant.name, sku: variant.sku, hsnCode: variant.product.taxClass!.hsnCode,
          quantity, weightGrams: variant.weightGrams, mrpPaise: variant.mrpPaise, unitPricePaise, couponPaise, taxRate, taxablePaise, taxPaise, totalPaise,
        })),
      },
      addresses: { create: [{ kind: "SHIPPING", ...shipping }, { kind: "BILLING", ...billing }] },
      payment: { create: { method: paymentMethod, amountPaise: priced.totalPaise } },
    },
  });
  await addHistory(tx, order.id, "PENDING", "CUSTOMER");
  if (paymentMethod === "BANK_TRANSFER") await notify(tx, { template: "order.awaiting_transfer", about: { order: id }, to: { email: buyer.email } });
  return order;
}

/** Prepares the online payment of an order. Safe to repeat: an order always keeps its first payment at the provider, so it is charged once. */
export async function startPayment({ db, payments }: Services, orderId: string): Promise<PaymentWindow> {
  const order = await db.order.findUniqueOrThrow({ where: { publicId: orderId }, include: { payment: true } });
  const payment = order.payment!;
  if (order.paymentMethod !== "ONLINE" || order.status !== "PENDING" || !order.reservedUntil || order.reservedUntil <= new Date()) {
    throw new AppError("CONFLICT", "This order can no longer be paid. Refresh the page to see where it is now.");
  }
  if (!payment.providerOrderId) {
    const { id } = await payments.createOrder({ reference: order.number, amountPaise: payment.amountPaise });
    // Only the first one counts. Nobody ever sees the other, so it cannot be paid.
    await db.payment.updateMany({ where: { id: payment.id, providerOrderId: null }, data: { provider: payments.name, providerOrderId: id } });
  }
  const saved = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
  return { provider: saved.provider!, providerOrderId: saved.providerOrderId! };
}

const CODE_MS = 10 * 60_000;
export const MAX_CODE_ATTEMPTS = 5;
export const codeHash = (keys: Keys, orderId: string, code: string) => keys.sign("order-code", `${orderId}:${code}`);

/** Sends the phone code that confirms a cash order (D-028). The code itself is never saved. */
export async function sendCode({ db, keys, messenger, rateLimiter }: Services, orderId: string): Promise<void> {
  const order = await db.order.findUniqueOrThrow({ where: { publicId: orderId } });
  if (order.paymentMethod !== "COD" || order.status !== "PENDING") return;
  if (!(await rateLimiter.allow(`order-code:${order.publicId}`, 5, 3600)) || !(await rateLimiter.allow(`order-code:phone:${order.phone}`, 8, 3600))) return;
  const code = randomDigits(6);
  await db.order.update({ where: { id: order.id }, data: { codeHash: codeHash(keys, orderId, code), codeExpiresAt: new Date(Date.now() + CODE_MS), codeAttempts: 0 } });
  await messenger.sms({ to: order.phone, text: `${code} is your code to confirm Healtheasy order ${order.number}, ${inRupees(order.totalPaise)}, cash on delivery. It works for 10 minutes.` });
}
