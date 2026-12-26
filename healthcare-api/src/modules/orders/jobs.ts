import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { checkPayment } from "../payments/messages.js";
import { sendRefund } from "../payments/refunds.js";
import { expireOrder, lockOrder } from "./lifecycle.js";

const HOUR = 60 * 60_000;

/** Gives up on one order whose time has run out, after asking the provider whether it was paid after all. */
export async function closeOrder(services: Services, id: bigint): Promise<boolean> {
  const { db } = services;
  const order = await db.order.findUniqueOrThrow({ where: { id }, include: { payment: true } });
  const { providerOrderId } = order.payment!;
  if (providerOrderId && order.payment!.status === "PENDING" && (await checkPayment(services, { providerOrderId }))) return false;
  return busyTransaction(db, async (tx) => expireOrder(tx, await lockOrder(tx, { id })));
}

/** Runs the same step for many records. One that fails must not stop the others; it is tried again next time. */
async function each<T extends { id: bigint }>({ logger }: Services, rows: T[], what: string, step: (row: T) => Promise<boolean>): Promise<number> {
  let done = 0;
  for (const row of rows) {
    try {
      if (await step(row)) done += 1;
    } catch (error) {
      logger.error({ err: error, id: String(row.id) }, what);
    }
  }
  return done;
}

export async function closeUnpaidOrders(services: Services) {
  const due = await services.db.order.findMany({
    where: { status: "PENDING", reservedUntil: { lte: new Date() }, bankTransfers: { none: { status: "SUBMITTED" } } },
    select: { id: true },
    orderBy: { reservedUntil: "asc" },
    take: 200,
  });
  return { closed: await each(services, due, "An unpaid order could not be closed", ({ id }) => closeOrder(services, id)) };
}

/** Finds payments whose message from the provider never arrived. */
export async function findMissedPayments(services: Services) {
  const waiting = await services.db.payment.findMany({
    where: { status: "PENDING", providerOrderId: { not: null }, createdAt: { gte: new Date(Date.now() - 72 * HOUR), lte: new Date(Date.now() - 2 * 60_000) } },
    select: { id: true, providerOrderId: true },
    orderBy: { id: "desc" },
    take: 300,
  });
  return { found: await each(services, waiting, "A payment could not be checked", ({ providerOrderId }) => checkPayment(services, { providerOrderId: providerOrderId! })) };
}

export async function sendRefunds(services: Services) {
  const due = await services.db.refund.findMany({ where: { status: "APPROVED", method: "ORIGINAL", nextAttemptAt: { lte: new Date() } }, select: { id: true }, orderBy: { id: "asc" }, take: 100 });
  return { sent: await each(services, due, "A refund could not be sent", ({ id }) => sendRefund(services, id)) };
}

/** Removes what nobody needs any more: old guest carts, and keys that only guard against quick repeats. */
export async function cleanCheckout({ db }: Services) {
  const before = (days: number) => new Date(Date.now() - days * 24 * HOUR);
  const carts = await db.cart.deleteMany({ where: { customerId: null, updatedAt: { lt: before(90) } } });
  const keys = await db.idempotencyKey.deleteMany({ where: { createdAt: { lt: before(30) } } });
  return { carts: carts.count, keys: keys.count };
}
