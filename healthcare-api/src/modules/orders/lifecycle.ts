import type { OrderStatus, Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import { found } from "../access/actor.js";
import { couponKey } from "../cart/pricing.js";
import { notify, notifyStaff } from "../notifications/notify.js";
import { createRefund } from "../payments/refunds.js";
import { redeemCoupon, releaseCoupon } from "../pricing/coupons.js";
import { returnUntil } from "../returns/rules.js";
import { readSetting } from "../settings/settings.js";
import { confirmReservations, heldUnits, releaseStock, reserveStock } from "../stock/stock.js";
import { orderInclude, type FullOrder } from "./views.js";

/** The only steps an order can take. */
export const STEPS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED", "EXPIRED"],
  CONFIRMED: ["DISPATCHED", "CANCELLED"],
  DISPATCHED: ["DELIVERED", "UNDELIVERED"],
  // A payment can still arrive after the time to pay has run out.
  EXPIRED: ["CONFIRMED", "CANCELLED"],
  DELIVERED: [],
  UNDELIVERED: [],
  CANCELLED: [],
};

/** Who made a step happen. */
export type By = { staffId: bigint } | "CUSTOMER" | "SYSTEM";
const actorOf = (by: By) => (typeof by === "object" ? ({ actorType: "STAFF", staffId: by.staffId } as const) : { actorType: by });

/** Locks an order and loads it as it is now. Everything that changes an order or its money starts here, so changes cannot cross. */
export async function lockOrder(tx: Transaction, where: Prisma.OrderWhereInput): Promise<FullOrder> {
  const { id } = found(await tx.order.findFirst({ where, select: { id: true } }), "order");
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
  return tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
}

export const addHistory = (tx: Transaction, orderId: bigint, status: OrderStatus, by: By, note: string | null = null) =>
  tx.orderStatusHistory.create({ data: { orderId, status, note, ...actorOf(by) } });

export async function moveTo(tx: Transaction, order: FullOrder, status: OrderStatus, by: By, { note = null, ...data }: Prisma.OrderUncheckedUpdateInput & { note?: string | null } = {}): Promise<void> {
  if (!STEPS[order.status].includes(status)) throw new AppError("CONFLICT", "This order has already moved on. Refresh the page to see where it is now.");
  await tx.order.update({ where: { id: order.id }, data: { ...data, status } });
  await addHistory(tx, order.id, status, by, note);
  order.status = status;
}

/** Puts an order on the list of things staff must look at, and tells them. */
export async function needAttention(tx: Transaction, order: FullOrder, reason: string): Promise<void> {
  await tx.order.update({ where: { id: order.id }, data: { attention: reason } });
  await notifyStaff(tx, { template: "staff.attention", about: { order: order.publicId }, key: String(Date.now()), extra: { reason } });
}

/** Holds stock for an order again, from batches that may be sold today. Gives back what it held before. */
export async function holdAgain(tx: Transaction, order: FullOrder, expiresAt: Date): Promise<boolean> {
  await releaseStock(tx, order.reservationRef, "RELEASED");
  // A new name, because each name can hold a batch only once.
  const [base, attempt = "1"] = order.reservationRef.split(":");
  const reference = `${base}:${Number(attempt) + 1}`;
  await tx.order.update({ where: { id: order.id }, data: { reservationRef: reference } });
  order.reservationRef = reference;
  try {
    await reserveStock(tx, { reference, items: order.items, expiresAt });
    return true;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await releaseStock(tx, reference, "RELEASED");
    return false;
  }
}

const unitsIn = (order: FullOrder) => order.items.reduce((sum, { quantity }) => sum + quantity, 0);

/** Confirms an order if its stock is still held or can be held again. Returns false when there is not enough stock. */
export async function confirmOrder(tx: Transaction, order: FullOrder, by: By, note: string | null = null): Promise<boolean> {
  // Confirmed before they are counted: this waits for a job that is giving the same units back.
  await confirmReservations(tx, order.reservationRef);
  if ((await heldUnits(tx, order.reservationRef)) !== unitsIn(order)) {
    if (!(await holdAgain(tx, order, new Date()))) return false;
    await confirmReservations(tx, order.reservationRef);
  }
  await moveTo(tx, order, "CONFIRMED", by, { note, confirmedAt: new Date(), reservedUntil: null, codeHash: null, codeExpiresAt: null });
  await notify(tx, { template: "order.confirmed", about: { order: order.publicId }, to: order });
  return true;
}

/** Cancels an order before dispatch, gives back its stock and coupon, and starts the refund of anything paid. */
export async function cancelOrder(tx: Transaction, order: FullOrder, by: By, reason: string): Promise<void> {
  if (order.status === "DISPATCHED" || order.status === "DELIVERED") throw new AppError("CONFLICT", "This order has already been sent, so it can no longer be cancelled.");
  await moveTo(tx, order, "CANCELLED", by, { note: reason, cancelReason: reason, reservedUntil: null });
  await releaseCoupon(tx, order.publicId);
  await releaseStock(tx, order.reservationRef, "RELEASED");
  // A buyer's own words are never sent, and a guest who never confirmed gets nothing: the address may be a stranger's.
  const byBuyer = by === "CUSTOMER";
  if (!byBuyer || order.customerId || order.confirmedAt) {
    await notify(tx, { template: "order.cancelled", about: { order: order.publicId }, to: { email: order.email }, extra: { reason: byBuyer ? "You cancelled it." : reason } });
  }
  if (order.payment?.status === "PAID") {
    await createRefund(tx, { order, reason: `Order cancelled: ${reason}`.slice(0, 500), requestedBy: typeof by === "object" ? { id: by.staffId } : null });
  }
}

/** Gives up on an order that was not paid or confirmed in time. */
export async function expireOrder(tx: Transaction, order: FullOrder): Promise<boolean> {
  const waiting = await tx.bankTransfer.count({ where: { orderId: order.id, status: "SUBMITTED" } });
  if (order.status !== "PENDING" || !order.reservedUntil || order.reservedUntil > new Date() || waiting) return false;
  await moveTo(tx, order, "EXPIRED", "SYSTEM", { note: "Not paid or confirmed in time" });
  await releaseCoupon(tx, order.publicId);
  await releaseStock(tx, order.reservationRef, "RELEASED");
  await notify(tx, { template: "order.expired", about: { order: order.publicId }, to: { email: order.email } });
  return true;
}

/** Uses the coupon of an expired order again, by the rules of the day it was placed. Returns false when it is used up by now. */
async function useCouponAgain(tx: Transaction, order: FullOrder): Promise<boolean> {
  if (!order.couponCode) return true;
  const customer = order.customerId ? await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, select: { publicId: true } }) : null;
  const buyer = { business: order.organisationId ? { id: order.organisationId } : null };
  try {
    await redeemCoupon(tx, { code: order.couponCode, customerKey: couponKey(customer, order.phone), buyer, subtotalPaise: order.subtotalPaise, reference: order.publicId, now: order.createdAt });
    return true;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return false;
  }
}

/** Records money that has arrived, and does what the order needs. Returns what was done, in words. */
export async function recordPayment(tx: Transaction, order: FullOrder, received: { providerPaymentId: string | null; amountPaise: number }, by: By): Promise<string> {
  const payment = order.payment!;
  if (payment.status === "PAID") {
    if (payment.providerPaymentId === received.providerPaymentId) return "Already recorded";
    await needAttention(tx, order, `A second payment arrived (${received.providerPaymentId}). Give it back in the payment provider's dashboard.`);
    return "Second payment, staff told";
  }
  if (received.amountPaise !== payment.amountPaise) {
    await needAttention(tx, order, `A payment with a wrong amount arrived (${received.providerPaymentId}). Check it in the payment provider's dashboard.`);
    return "Wrong amount, staff told";
  }
  await tx.payment.update({ where: { id: payment.id }, data: { status: "PAID", paidAt: new Date(), providerPaymentId: received.providerPaymentId } });
  order.payment = { ...payment, status: "PAID", providerPaymentId: received.providerPaymentId };

  const late = order.status === "EXPIRED";
  if (order.status === "PENDING" || late) {
    const couponHolds = !late || (await useCouponAgain(tx, order));
    if (couponHolds && (await confirmOrder(tx, order, by, late ? "Paid after the time to pay had run out" : null))) {
      if (late) await needAttention(tx, order, "Paid after the time to pay had run out. Stock was still available, so the order goes ahead.");
      return late ? "Paid late, order confirmed" : "Order confirmed";
    }
    await cancelOrder(tx, order, "SYSTEM", couponHolds ? "Sold out before the payment arrived" : "The coupon was used up before the payment arrived");
    await needAttention(tx, order, `Paid too late: ${couponHolds ? "the products were sold out" : "the coupon was used up"}. The order was cancelled and the refund was started.`);
    return `Paid late without ${couponHolds ? "stock" : "coupon"}, refund started`;
  }
  await createRefund(tx, { order, reason: "Payment arrived after the order was cancelled", requestedBy: null });
  await needAttention(tx, order, "A payment arrived after the order was cancelled. The refund was started.");
  return "Order was cancelled, refund started";
}

/** Marks a sent order as delivered. A cash order is paid at that moment. */
export async function deliverOrder(tx: Transaction, order: FullOrder, by: By, at = new Date()): Promise<void> {
  await moveTo(tx, order, "DELIVERED", by, { deliveredAt: at, attention: null });
  await tx.shipment.updateMany({ where: { orderId: order.id }, data: { status: "DELIVERED" } });
  if (order.paymentMethod === "COD") await tx.payment.update({ where: { orderId: order.id }, data: { status: "PAID", paidAt: at } });
  await notify(tx, { template: "order.delivered", about: { order: order.publicId }, to: { email: order.email } });
}

/** The last moment to ask for a return, or null when nothing can be returned. */
export async function returnDeadline(tx: Transaction, order: Pick<FullOrder, "status" | "deliveredAt">): Promise<Date | null> {
  if (order.status !== "DELIVERED" || !order.deliveredAt) return null;
  const { returnDays } = await readSetting(tx, "checkout");
  return returnUntil(order.deliveredAt, returnDays);
}
