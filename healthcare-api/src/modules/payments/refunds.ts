import type { Refund } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { issueCreditNote } from "../invoices/issue.js";
import { inRupees, shareOut, valueOfUnits } from "../orders/money.js";
import type { FullOrder } from "../orders/views.js";
import { notify, notifyStaff } from "../notifications/notify.js";
import { readSetting } from "../settings/settings.js";

/** One part of a refund. `item` is the order item's public ID, or null for the delivery charge. */
export type RefundLine = { item: string | null; quantity: number; amountPaise: number };
export const linesOf = (refund: Pick<Refund, "lines">) => refund.lines as RefundLine[];

type OrderMoney = Pick<FullOrder, "items" | "refunds" | "totalPaise">;

/** What has not been given back yet, for each item and for delivery. */
export function refundable(order: OrderMoney): (RefundLine & { fullQuantity: number; fullPaise: number })[] {
  const earlier = order.refunds.filter(({ status }) => status !== "REJECTED").flatMap(linesOf);
  const goodsPaise = order.items.reduce((sum, { totalPaise }) => sum + totalPaise, 0);
  const lines = [
    ...order.items.map(({ publicId, quantity, totalPaise }) => ({ item: publicId as string | null, fullQuantity: quantity, fullPaise: totalPaise })),
    { item: null, fullQuantity: 1, fullPaise: order.totalPaise - goodsPaise },
  ];
  return lines.map((line) => {
    const used = earlier.filter(({ item }) => item === line.item);
    return {
      ...line,
      quantity: line.fullQuantity - used.reduce((sum, { quantity }) => sum + quantity, 0),
      amountPaise: line.fullPaise - used.reduce((sum, { amountPaise }) => sum + amountPaise, 0),
    };
  });
}

type Choice = { items?: { orderItemId: bigint; quantity: number }[]; shipping?: boolean; amountPaise?: number };

/** Turns what staff chose into amounts. With no choice, everything that is left. */
export function refundLines(order: OrderMoney, { items, shipping, amountPaise }: Choice): RefundLine[] {
  const left = refundable(order);
  if (amountPaise !== undefined) {
    if (amountPaise > left.reduce((sum, line) => sum + line.amountPaise, 0)) throw new AppError("CONFLICT", "This is more than can still be refunded for this order.");
    const parts = shareOut(amountPaise, left.map((line) => line.amountPaise));
    return left.flatMap(({ item }, index) => (parts[index] ? [{ item, quantity: 0, amountPaise: parts[index] }] : []));
  }
  if (!items && shipping === undefined) return left.flatMap(({ item, quantity, amountPaise: amount }) => (amount > 0 ? [{ item, quantity, amountPaise: amount }] : []));
  const lines = (items ?? []).map(({ orderItemId, quantity }) => {
    const item = order.items.find(({ id }) => id === orderItemId);
    const line = left.find((row) => row.item === item?.publicId);
    if (!item || !line || quantity > line.quantity) throw new AppError("CONFLICT", "More units were chosen than can still be refunded.");
    return { item: item.publicId as string | null, quantity, amountPaise: Math.min(valueOfUnits(item, item.quantity - line.quantity, quantity), line.amountPaise) };
  });
  const delivery = left.find(({ item }) => item === null)!;
  if (shipping) lines.push({ item: null, quantity: delivery.quantity, amountPaise: delivery.amountPaise });
  return lines.filter((line) => line.amountPaise > 0);
}

type NewRefund = Choice & {
  order: FullOrder;
  reason: string;
  /** Empty when the system starts it, as after a cancellation by the buyer. */
  requestedBy: { id: bigint } | null;
  /** The person asking may not refund on their own, whatever the amount. */
  needsApproval?: boolean;
  returnRequestId?: bigint;
  destinationEncrypted?: string | null;
};

/** Starts a refund. Call it with the order locked, so refunds of one order never pass each other. Nothing is sent yet. */
export async function createRefund(tx: Transaction, input: NewRefund): Promise<Refund> {
  const { order, reason, requestedBy, needsApproval = false, returnRequestId, destinationEncrypted = null } = input;
  const payment = order.payment;
  if (payment?.status !== "PAID") throw new AppError("CONFLICT", "Nothing has been paid for this order, so there is nothing to refund.");
  // Read again: an earlier step of the same work may have added one.
  order.refunds = await tx.refund.findMany({ where: { orderId: order.id }, orderBy: { id: "asc" } });
  const lines = refundLines(order, input);
  const amountPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0);
  if (amountPaise <= 0) throw new AppError("CONFLICT", "There is nothing left to refund for this choice.");

  const before = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
  if (before.refundedPaise + amountPaise > before.amountPaise) throw new AppError("CONFLICT", "This is more than can still be refunded for this order.");
  await tx.payment.update({ where: { id: payment.id }, data: { refundedPaise: { increment: amountPaise } } });

  const { refundApprovalPaise } = await readSetting(tx, "checkout");
  // Earlier refunds count too, so a large one cannot be split into small ones.
  const waits = requestedBy !== null && (needsApproval || before.refundedPaise + amountPaise > refundApprovalPaise);
  const refund = await tx.refund.create({
    data: {
      orderId: order.id,
      paymentId: payment.id,
      returnRequestId: returnRequestId ?? null,
      method: payment.method === "ONLINE" ? "ORIGINAL" : "MANUAL",
      status: waits ? "REQUESTED" : "APPROVED",
      amountPaise,
      lines,
      reason,
      destinationEncrypted,
      requestedById: requestedBy?.id ?? null,
    },
  });
  if (!waits) await startRefund(tx, order, refund);
  return refund;
}

/** What happens once a refund may go ahead: the credit note, and either the provider or the buyer's bank details. */
export async function startRefund(tx: Transaction, order: FullOrder, refund: Refund): Promise<void> {
  if (order.invoice) await issueCreditNote(tx, { order, invoice: order.invoice, reason: refund.reason, lines: linesOf(refund), refundId: refund.id });
  if (refund.method === "ORIGINAL") await tx.refund.update({ where: { id: refund.id }, data: { nextAttemptAt: new Date() } });
  else if (!refund.destinationEncrypted) {
    await notify(tx, { template: "refund.details_needed", about: { order: order.publicId }, key: refund.publicId, to: { email: order.email } });
  }
}

/** A refund the bank sent back is paid a second time by hand. That message needs its own key, or it counts as a repeat of the first. */
export const refundDone = (tx: Transaction, order: { publicId: string; email: string; phone: string }, refund: { publicId: string; amountPaise: number }, byHand = false) =>
  notify(tx, { template: "refund.completed", about: { order: order.publicId }, key: byHand ? `${refund.publicId}:manual` : refund.publicId, to: order, extra: { amount: inRupees(refund.amountPaise) } });

export const MAX_REFUND_ATTEMPTS = 8;
const CLAIM_MS = 10 * 60_000;

/**
 * Sends one approved refund to the payment provider. The claim is one update, so two workers never send the same refund at once,
 * and our reference makes a repeat after a timeout harmless.
 */
export async function sendRefund({ db, payments, logger }: Services, id: bigint): Promise<boolean> {
  const now = new Date();
  const claimed = await db.refund.updateMany({
    where: { id, status: "APPROVED", method: "ORIGINAL", nextAttemptAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + CLAIM_MS) },
  });
  if (!claimed.count) return false;
  const refund = await db.refund.findUniqueOrThrow({ where: { id }, include: { payment: true, order: true } });
  try {
    const { id: providerRefundId } = await payments.refund({ paymentId: refund.payment.providerPaymentId!, amountPaise: refund.amountPaise, reference: refund.publicId });
    await busyTransaction(db, async (tx) => {
      const done = await tx.refund.updateMany({ where: { id, status: "APPROVED" }, data: { status: "COMPLETED", providerRefundId, completedAt: new Date(), nextAttemptAt: null, lastError: null } });
      if (done.count) await refundDone(tx, refund.order, refund);
    });
    return true;
  } catch (error) {
    logger.error({ err: error, refund: refund.publicId }, "A refund could not be sent");
    const giveUp = refund.attempts >= MAX_REFUND_ATTEMPTS;
    await db.$transaction(async (tx) => {
      await tx.refund.updateMany({
        where: { id, status: "APPROVED" },
        data: { lastError: "The payment provider did not accept the refund.", nextAttemptAt: giveUp ? null : new Date(Date.now() + 60_000 * 2 ** refund.attempts) },
      });
      if (giveUp) {
        const reason = "A refund could not be sent after several tries.";
        await tx.order.update({ where: { id: refund.orderId }, data: { attention: reason } });
        await notifyStaff(tx, { template: "staff.attention", about: { order: refund.order.publicId }, key: `refund:${refund.publicId}`, extra: { reason } });
      }
    });
    return false;
  }
}
