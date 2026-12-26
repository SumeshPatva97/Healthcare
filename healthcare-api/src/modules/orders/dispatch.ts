import { indiaDate, toDay } from "../../lib/dates.js";
import type { Booking, CourierMessage } from "../../lib/courier.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { issueCreditNote, issueInvoice, sellerDetails } from "../invoices/issue.js";
import { notify } from "../notifications/notify.js";
import { createRefund, refundLines } from "../payments/refunds.js";
import { recordMovement, takeStock } from "../stock/stock.js";
import { found } from "../access/actor.js";
import { deliverOrder, lockOrder, moveTo, needAttention } from "./lifecycle.js";
import { addressOf, type FullOrder } from "./views.js";

export type PickLine = { itemId: string; batchNumber: string; expiresOn: string; quantity: number; problem: string | null };

/** The batches to pack, or those that were sent. A problem means that a batch may not be sold any more. */
export async function pickingList(tx: Transaction, order: FullOrder): Promise<PickLine[]> {
  const today = indiaDate();
  if (order.status === "PENDING" || order.status === "CONFIRMED") {
    const held = await tx.stockReservation.findMany({
      where: { reference: order.reservationRef, status: { in: ["ACTIVE", "CONFIRMED"] } },
      include: { level: { include: { batch: true } } },
      orderBy: { id: "asc" },
    });
    return held.map(({ quantity, level: { batch } }) => ({
      itemId: order.items.find(({ variantId }) => variantId === batch.variantId)!.publicId,
      batchNumber: batch.batchNumber,
      expiresOn: toDay(batch.expiresOn),
      quantity,
      problem: batch.status === "RECALLED" ? "This batch was recalled." : batch.status === "BLOCKED" ? "This batch is blocked." : batch.sellUntil < today ? "This batch is too close to its expiry date." : null,
    }));
  }
  const sent = await tx.orderItemBatch.findMany({ where: { orderItem: { orderId: order.id } }, include: { orderItem: true, level: { include: { batch: true } } }, orderBy: { id: "asc" } });
  return sent.map(({ quantity, orderItem, level: { batch } }) => ({ itemId: orderItem.publicId, batchNumber: batch.batchNumber, expiresOn: toDay(batch.expiresOn), quantity, problem: null }));
}

/** Everything that must be true before goods leave. Checked before the courier is booked, and again with the order locked. */
async function assertReady(tx: Transaction, order: FullOrder): Promise<void> {
  if (order.status !== "CONFIRMED") throw new AppError("CONFLICT", "Only a confirmed order can be dispatched. Refresh the page to see where it is now.");
  if (order.paymentMethod !== "COD" && order.payment?.status !== "PAID") throw new AppError("CONFLICT", "This order has not been paid, so it cannot be dispatched.");
  await sellerDetails(tx);
  const picks = await pickingList(tx, order);
  const bad = picks.find(({ problem }) => problem);
  if (bad) throw new AppError("CONFLICT", `Batch ${bad.batchNumber}: ${bad.problem} Choose other batches first.`);
}

export type DispatchChoice = { courier: true } | { courier: false; courierName: string; trackingNumber: string; trackingUrl: string | null };

/** Sends an order: books the courier, takes the units out of stock, and issues the invoice, all together or not at all. */
export async function dispatchOrder(services: Services, where: Prisma.OrderWhereInput, staffId: bigint, choice: DispatchChoice, also: (tx: Transaction, order: FullOrder) => Promise<void>): Promise<string> {
  const { db, courier, logger } = services;
  let booking: Booking | null = null;
  if (choice.courier) {
    const { id } = found(await db.order.findFirst({ where, select: { id: true } }), "order");
    const order = await busyTransaction(db, async (tx) => {
      const row = await lockOrder(tx, { id });
      await assertReady(tx, row);
      return row;
    });
    // Repeating this for the same order gives the same booking, so two people cannot order two pickups.
    booking = await courier
      .book({
        reference: order.number,
        weightGrams: order.items.reduce((sum, { weightGrams, quantity }) => sum + weightGrams * quantity, 0),
        valuePaise: order.totalPaise,
        collectPaise: order.paymentMethod === "COD" ? order.totalPaise : 0,
        to: addressOf(order, "SHIPPING"),
      })
      .catch((error: unknown) => {
        logger.error({ err: error, order: order.publicId }, "The courier could not be booked");
        throw new AppError("CONFLICT", "The courier could not be booked. Try again, or type the tracking details of another courier.");
      });
  }
  const { courierName, trackingNumber, trackingUrl } = booking ?? (choice as Exclude<DispatchChoice, { courier: true }>);
  const parcel = { provider: booking ? courier.name : "manual", providerShipmentId: booking?.id ?? null, courierName, trackingNumber, trackingUrl };
  try {
    return await busyTransaction(db, async (tx) => {
      const order = await lockOrder(tx, where);
      await assertReady(tx, order);
      const taken = await takeStock(tx, { reference: order.reservationRef, orderNumber: order.number, staffId });
      if (taken.reduce((sum, { quantity }) => sum + quantity, 0) !== order.items.reduce((sum, { quantity }) => sum + quantity, 0)) {
        throw new AppError("CONFLICT", "The held stock does not match the order. Choose other batches first.");
      }
      const batchNumbers = new Map<bigint, string[]>();
      for (const { levelId, quantity, level } of taken) {
        const item = order.items.find(({ variantId }) => variantId === level.batch.variantId)!;
        await tx.orderItemBatch.create({ data: { orderItemId: item.id, levelId, quantity } });
        batchNumbers.set(item.id, [...(batchNumbers.get(item.id) ?? []), level.batch.batchNumber]);
      }
      await issueInvoice(tx, order, batchNumbers);
      await tx.shipment.create({
        data: { orderId: order.id, ...parcel },
      });
      await moveTo(tx, order, "DISPATCHED", { staffId }, { dispatchedAt: new Date(), attention: null });
      await notify(tx, { template: "order.dispatched", about: { order: order.publicId }, to: order });
      await also(tx, order);
      return order.publicId;
    });
  } catch (error) {
    // Someone else may have dispatched with this booking a moment ago, and then it must stay.
    if (booking && !(await db.shipment.findUnique({ where: { providerShipmentId: booking.id } }))) {
      const { id } = booking;
      services.background(() => courier.cancel(id));
    }
    throw error;
  }
}

/** Takes back an order the courier could not deliver: good units return to stock, and the invoice is cancelled with a credit note. */
export async function takeBack(tx: Transaction, order: FullOrder, staffId: bigint, checked: { itemId: string; sellable: number; discarded: number }[]): Promise<void> {
  await moveTo(tx, order, "UNDELIVERED", { staffId }, { attention: null });
  for (const item of order.items) {
    const result = checked.find(({ itemId }) => itemId === item.publicId);
    if (!result || result.sellable + result.discarded !== item.quantity) throw new AppError("CONFLICT", `Say what happened to all ${item.quantity} units of ${item.productName}.`);
    let left = result.sellable;
    const batches = await tx.orderItemBatch.findMany({ where: { orderItemId: item.id }, orderBy: { levelId: "asc" } });
    for (const { levelId, quantity } of batches) {
      const back = Math.min(left, quantity);
      if (back > 0) await recordMovement(tx, { levelId, type: "RETURN", quantity: back, reference: order.number, reason: "Not delivered", staffId });
      left -= back;
    }
  }
  await tx.shipment.updateMany({ where: { orderId: order.id }, data: { status: "RETURNED" } });
  const reason = "The order could not be delivered";
  if (order.payment?.status === "PAID") {
    // Everything may have been refunded while the parcel was on its way, with its credit notes.
    if (order.payment.refundedPaise < order.payment.amountPaise) await createRefund(tx, { order, reason, requestedBy: { id: staffId } });
  } else await issueCreditNote(tx, { order, invoice: order.invoice!, reason, lines: refundLines(order, {}), refundId: null });
}

/** Saves a tracking message. A repeated one changes nothing, and an older one never replaces a newer state. */
export async function receiveCourierMessage({ db, logger }: Pick<Services, "db" | "logger">, message: CourierMessage): Promise<void> {
  await busyTransaction(db, async (tx) => {
    const known = await tx.shipment.findUnique({ where: { providerShipmentId: message.shipmentId } });
    if (!known) return logger.warn({ shipment: message.shipmentId }, "A tracking message arrived for an unknown shipment");
    const order = await lockOrder(tx, { id: known.orderId });
    const saved = await tx.shipmentEvent.createMany({
      data: [{ shipmentId: known.id, eventId: message.eventId, status: message.status, place: message.place?.slice(0, 120) ?? null, occurredAt: message.occurredAt }],
      skipDuplicates: true,
    });
    if (!saved.count || order.status !== "DISPATCHED") return;
    const newest = await tx.shipmentEvent.findFirstOrThrow({ where: { shipmentId: known.id }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }] });
    await tx.shipment.update({ where: { id: known.id }, data: { status: newest.status } });
    // A parcel that came back was not delivered, whatever an older message says.
    if (message.status === "DELIVERED" && newest.status !== "RETURNED") await deliverOrder(tx, order, "SYSTEM", message.occurredAt);
    if (message.status === "RETURNED") await needAttention(tx, order, "The courier brought the parcel back. Check the goods and mark the order as undelivered.");
  });
}
