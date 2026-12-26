import { AppError } from "../../lib/errors.js";
import type { PaymentMessage } from "../../lib/payments.js";
import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { notify } from "../notifications/notify.js";
import { lockOrder, needAttention, recordPayment } from "../orders/lifecycle.js";

/** Handles a message whose signature has been checked. Each one counts once, however often the provider sends it. */
export async function receiveMessage({ db, payments, logger }: Pick<Services, "db" | "payments" | "logger">, message: PaymentMessage): Promise<void> {
  const { name: provider } = payments;
  await busyTransaction(db, async (tx) => {
    // Counted before the refund is looked up, so one that is saved in between is found.
    const beingSent = message.type === "REFUND_FAILED" ? await tx.refund.count({ where: { status: "APPROVED", method: "ORIGINAL", attempts: { gt: 0 }, nextAttemptAt: { not: null } } }) : 0;
    const payment = message.providerOrderId
      ? await tx.payment.findUnique({ where: { providerOrderId: message.providerOrderId } })
      : message.providerRefundId
        ? (await tx.refund.findUnique({ where: { providerRefundId: message.providerRefundId }, include: { payment: true } }))?.payment
        : null;
    const order = payment && (await lockOrder(tx, { id: payment.orderId }));
    const saved = await tx.paymentEvent.createMany({
      data: [{ provider, eventId: message.eventId, type: message.type, paymentId: payment?.id ?? null, outcome: "Received" }],
      skipDuplicates: true,
    });
    if (!saved.count) return;
    // It may be about a refund whose ID is not saved yet. The error makes the provider send the message again.
    if (!payment && beingSent) throw new AppError("CONFLICT", "This refund is not known yet. Send the message again later.");

    let outcome = "Nothing to do";
    if (!order) {
      outcome = "Unknown payment";
      if (message.type === "PAID") logger.error({ provider, providerOrderId: message.providerOrderId }, "A payment arrived for an unknown order");
    } else if (message.type === "PAID") {
      outcome = await recordPayment(tx, order, message, "SYSTEM");
    } else if (message.type === "REFUND_FAILED" && message.providerRefundId) {
      const reopened = await tx.refund.updateMany({
        where: { providerRefundId: message.providerRefundId, status: "COMPLETED" },
        // Sending it to the same card or account again would fail again, so staff pay it by hand.
        data: { status: "APPROVED", method: "MANUAL", completedAt: null, providerRefundId: null, lastError: "The bank did not accept the refund to the original payment." },
      });
      if (reopened.count) {
        await needAttention(tx, order, "The bank did not accept a refund to the original payment. The buyer was asked for a UPI ID or bank account. Pay it under Refunds.");
        await notify(tx, { template: "refund.details_needed", about: { order: order.publicId }, key: message.eventId, to: { email: order.email } });
        outcome = "Refund opened again";
      }
    }
    await tx.paymentEvent.updateMany({ where: { provider, eventId: message.eventId }, data: { outcome } });
  });
}

/** Asks the provider about an unfinished payment, in case its message was lost. Returns true when it was paid. */
export async function checkPayment(services: Pick<Services, "db" | "payments" | "logger">, payment: { providerOrderId: string }): Promise<boolean> {
  const paid = await services.payments.findPayment(payment.providerOrderId);
  if (!paid) return false;
  await receiveMessage(services, { eventId: `found:${paid.id}`, type: "PAID", providerOrderId: payment.providerOrderId, providerPaymentId: paid.id, providerRefundId: null, amountPaise: paid.amountPaise });
  return true;
}
