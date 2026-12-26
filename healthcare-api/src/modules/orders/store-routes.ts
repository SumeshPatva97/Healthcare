import { randomUUID } from "node:crypto";
import { dateTime, email, idParams, listOf, optionalText, orNull, pageOf, pageQuery, phone, pincode, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition, type Shopper } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { safeEqual, sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { cartView, changeCart, findCart, lockCart, MAX_CART_LINES, mergeCarts, showCart } from "../cart/cart.js";
import { buyerOf, couponKey, priceLines } from "../cart/pricing.js";
import { postalAddress } from "../customers/address.js";
import { fieldError } from "../customers/helpers.js";
import { creditNoteInclude, invoiceInclude, showCreditNote, showInvoice, taxDocumentView } from "../invoices/views.js";
import { notify, notifyStaff } from "../notifications/notify.js";
import { encryptDestination, refundDestination } from "../payments/destination.js";
import { receiveMessage } from "../payments/messages.js";
import { readSetting } from "../settings/settings.js";
import { assertDelivered, checkDelivery } from "./delivery.js";
import { accessKey, heldBy, keyQuery } from "./holder.js";
import { once } from "./idempotency.js";
import { cancelOrder, confirmOrder, lockOrder, returnDeadline } from "./lifecycle.js";
import { codeHash, createOrder, MAX_CODE_ATTEMPTS, paymentMethods, sendCode, startPayment } from "./place.js";
import { orderFields, orderInclude, orderStatus, paymentMethod, showOrder } from "./views.js";

const window = z.object({ provider: z.string(), providerOrderId: z.string() }).openapi("PaymentWindow");
const storeOrder = z
  .object({
    ...orderFields,
    can: z.object({ pay: z.boolean(), confirmCode: z.boolean(), cancel: z.boolean(), return: z.boolean(), sendTransfer: z.boolean(), addRefundDetails: z.boolean() }),
    returnUntil: dateTime.nullable(),
    bank: z.object({ accountName: z.string(), accountNumber: z.string(), ifsc: z.string(), bankName: z.string() }).nullable(),
    transfers: z.array(z.object({ reference: z.string(), status: z.enum(["SUBMITTED", "CONFIRMED", "REJECTED"]), note: z.string().nullable(), createdAt: dateTime })),
    refunds: z.array(
      z.object({ id: publicId, amountPaise: z.number(), status: z.enum(["REQUESTED", "APPROVED", "COMPLETED", "REJECTED"]), method: z.enum(["ORIGINAL", "MANUAL"]), needsDetails: z.boolean(), completedAt: dateTime.nullable() }),
    ),
  })
  .openapi("StoreOrder");
const placedOrder = storeOrder.extend({ key: z.string().nullable(), window: orNull(window) }).openapi("PlacedOrder");
const orderRow = z
  .object({ id: publicId, number: z.string(), status: orderStatus, createdAt: dateTime, totalPaise: z.number(), paymentMethod, units: z.number(), firstItem: z.string(), needsAction: z.boolean() })
  .openapi("OrderRow");
const checkoutView = z
  .object({
    cart: cartView,
    /** `UNKNOWN` means the delivery company could not be asked. */
    delivery: z.object({ status: z.enum(["DELIVERABLE", "NOT_DELIVERABLE", "UNKNOWN"]), minDays: z.number().nullable(), maxDays: z.number().nullable() }).nullable(),
    methods: z.array(z.object({ method: paymentMethod, allowed: z.boolean(), reason: z.string().nullable() })),
    returnDays: z.number(),
  })
  .openapi("Checkout");

const MAX_ADDRESSES = 20;

export function orderStoreRoutes(services: Services): RouteDefinition[] {
  const { db, keys, rateLimiter, logger } = services;
  const access = { kind: "shopper" } as const;
  const rateLimit = { limit: 60, windowSeconds: 600 };
  type Holder = Shopper & { params: { id: string }; query: { key?: string | undefined } };
  const held = ({ customer, guest, params, query }: Holder) => heldBy(keys, { customer, guest }, params.id, query.key);

  async function show(tx: Transaction, where: Prisma.OrderWhereInput) {
    const order = found(await tx.order.findFirst({ where, include: { ...orderInclude, bankTransfers: { orderBy: { id: "desc" } } } }), "order");
    const [until, business] = await Promise.all([returnDeadline(tx, order), readSetting(tx, "business")]);
    const waiting = order.status === "PENDING" && order.reservedUntil !== null && order.reservedUntil > new Date();
    const sendTransfer = order.status === "PENDING" && order.paymentMethod === "BANK_TRANSFER" && !order.bankTransfers.some(({ status }) => status === "SUBMITTED");
    const refunds = order.refunds.map((row) => ({
      ...row,
      id: row.publicId,
      needsDetails: row.method === "MANUAL" && (row.status === "REQUESTED" || row.status === "APPROVED") && row.destinationEncrypted === null,
      completedAt: row.completedAt?.toISOString() ?? null,
    }));
    return {
      ...showOrder(order),
      can: {
        pay: waiting && order.paymentMethod === "ONLINE",
        confirmCode: waiting && order.paymentMethod === "COD",
        cancel: order.status === "PENDING" || order.status === "CONFIRMED",
        return: until !== null && until > new Date(),
        sendTransfer,
        addRefundDetails: refunds.some(({ needsDetails }) => needsDetails),
      },
      returnUntil: until?.toISOString() ?? null,
      bank:
        order.status === "PENDING" && order.paymentMethod === "BANK_TRANSFER"
          ? { accountName: business.bankAccountName, accountNumber: business.bankAccountNumber, ifsc: business.bankIfsc, bankName: business.bankName }
          : null,
      transfers: order.bankTransfers.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      refunds,
    };
  }

  /** Changes an order the caller may open, and shows the result. */
  const change = (caller: Holder, work: (tx: Transaction, order: Awaited<ReturnType<typeof lockOrder>>) => Promise<void>) =>
    busyTransaction(db, async (tx) => {
      const order = await lockOrder(tx, held(caller));
      await work(tx, order);
      return show(tx, { id: order.id });
    });

  return [
    defineRoute({
      method: "post",
      path: "/v1/store/checkout/preview",
      summary: "The order as it would be placed now: total, delivery and ways to pay. Saves nothing.",
      access,
      rateLimit: { limit: 120, windowSeconds: 600 },
      body: z.object({ shipping: postalAddress.nullish(), pincode: pincode.optional(), paymentMethod: paymentMethod.optional() }),
      responses: { 200: { description: "The checkout", schema: checkoutView } },
      async handler({ customer, guest, body }) {
        await mergeCarts(services, { customer, guest });
        const target = body.shipping?.pincode ?? body.pincode;
        const [cart, delivery] = await Promise.all([findCart(db, { customer, guest }), target ? checkDelivery(services, target) : null]);
        const priced = await priceLines(db, { buyer: buyerOf(customer), lines: cart?.items ?? [], couponCode: cart?.couponCode ?? null, customerKey: couponKey(customer, body.shipping?.phone ?? null) });
        return { cart: showCart(priced), delivery, methods: paymentMethods(priced, buyerOf(customer).business !== null), returnDays: priced.rules.returnDays };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders",
      summary: "Place an order. The same key always gives the same order.",
      access,
      rateLimit: { limit: 30, windowSeconds: 600 },
      body: z.object({
        idempotencyKey: z.uuid(),
        email,
        phone,
        shipping: postalAddress,
        /** Null means the same as the delivery address. */
        billing: postalAddress.nullable(),
        paymentMethod,
        note: optionalText(500),
        expectedTotalPaise: z.number().int(),
        saveAddress: z.boolean().default(false),
        acceptTerms: z.literal(true, "Accept the terms to place the order."),
      }),
      responses: { 201: { description: "The order. `key` opens a guest's order, and `window` starts an online payment.", schema: placedOrder } },
      async handler({ customer, guest, body }) {
        const caller = customer?.publicId ?? (guest && sha256(guest));
        if (!caller) throw new AppError("CONFLICT", "Your cart is empty.");
        const { idempotencyKey, saveAddress, billing, ...input } = body;
        await assertDelivered(services, input.shipping.pincode);
        await mergeCarts(services, { customer, guest });

        const { id, repeated } = await once(db, { caller, operation: "order", key: idempotencyKey, body }, async (tx, orderId) => {
          const cart = await lockCart(tx, { customer, guest });
          await createOrder(tx, {
            ...input,
            id: orderId,
            customer,
            // A customer's messages go to the address they have confirmed.
            buyer: { email: customer?.email ?? input.email, phone: input.phone },
            lines: cart?.items ?? [],
            couponCode: cart?.couponCode ?? null,
            billing: billing ?? input.shipping,
          });
          await tx.cartItem.deleteMany({ where: { cartId: cart!.id } });
          await tx.cart.update({ where: { id: cart!.id }, data: { couponCode: null } });
          if (customer && saveAddress && (await tx.customerAddress.count({ where: { customerId: customer.id } })) < MAX_ADDRESSES) {
            const isDefault = !(await tx.customerAddress.findFirst({ where: { customerId: customer.id, isDefault: true } }));
            await tx.customerAddress.create({ data: { ...input.shipping, isDefault, customerId: customer.id } });
          }
        });
        if (input.paymentMethod === "COD" && !repeated) services.background(() => sendCode(services, id));
        let payment = null;
        if (input.paymentMethod === "ONLINE") {
          // The order exists either way. If the provider does not answer, the buyer can pay from the order page.
          payment = await startPayment(services, id).catch((error: unknown) => {
            if (!(error instanceof AppError)) logger.error({ err: error, order: id }, "The payment could not be started");
            return null;
          });
        }
        return { ...(await show(db, { publicId: id })), key: customer ? null : accessKey(keys, "order", id), window: payment };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/orders",
      summary: "The customer's own orders, and those of the business they buy for",
      access: { kind: "customer" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: { 200: { description: "Newest first", schema: listOf(orderRow) } },
      async handler({ customer, query }) {
        const where: Prisma.OrderWhereInput = { OR: [{ customerId: customer.id }, ...(customer.business ? [{ organisationId: customer.business.id }] : [])] };
        const [rows, total] = await Promise.all([
          db.order.findMany({ where, include: { items: { orderBy: { id: "asc" } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          db.order.count({ where }),
        ]);
        return {
          data: rows.map((row) => ({
            ...row,
            id: row.publicId,
            createdAt: row.createdAt.toISOString(),
            units: row.items.reduce((sum, { quantity }) => sum + quantity, 0),
            firstItem: row.items[0]?.productName ?? "",
            needsAction: row.status === "PENDING",
          })),
          meta: { page: query.page, pageSize: query.pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/find",
      summary: "Send a guest the link to an order again",
      access: { kind: "public" },
      rateLimit: { limit: 10, windowSeconds: 3600 },
      body: z.object({ number: z.string().trim().toUpperCase().min(1, "Enter the order number.").max(20), email }),
      responses: { 202: { description: "The same answer whether or not the order exists" } },
      async handler({ body }) {
        if (!(await rateLimiter.allow(`find-order:${sha256(body.email)}`, 5, 3600))) return;
        const order = await db.order.findUnique({ where: { number: body.number } });
        if (order && safeEqual(order.email, body.email)) await db.$transaction((tx) => notify(tx, { template: "order.link", about: { order: order.publicId }, key: randomUUID(), to: { email: order.email } }));
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/orders/{id}",
      summary: "One order",
      access,
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "The order", schema: storeOrder } },
      handler: (caller) => show(db, held(caller)),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/pay",
      summary: "Start or continue the online payment. An order keeps one payment, so it is never charged twice.",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "What the payment window needs", schema: window } },
      async handler(caller) {
        const { publicId: id } = found(await db.order.findFirst({ where: held(caller), select: { publicId: true } }), "order");
        return startPayment(services, id);
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/send-code",
      summary: "Send a new phone code for a cash order",
      access,
      rateLimit: { limit: 10, windowSeconds: 3600 },
      params: idParams,
      query: keyQuery,
      responses: { 202: { description: "Sent, unless too many were sent already" } },
      async handler(caller) {
        const { publicId: id } = found(await db.order.findFirst({ where: held(caller), select: { publicId: true } }), "order");
        services.background(() => sendCode(services, id));
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/confirm-cod",
      summary: "Confirm a cash order with the code sent to the phone",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      body: z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.") }),
      responses: { 200: { description: "Confirmed", schema: storeOrder } },
      async handler({ body, ...caller }) {
        const order = found(await db.order.findFirst({ where: held(caller) }), "order");
        if (order.paymentMethod !== "COD" || order.status !== "PENDING") throw new AppError("CONFLICT", "This order does not need a code any more. Refresh the page to see where it is now.");
        // Counted before comparing, and outside the change below, so wrong guesses always count.
        const counted = await db.order.updateMany({
          where: { id: order.id, codeHash: order.codeHash, codeExpiresAt: { gt: new Date() }, codeAttempts: { lt: MAX_CODE_ATTEMPTS } },
          data: { codeAttempts: { increment: 1 } },
        });
        if (!order.codeHash || !counted.count) throw fieldError("code", "This code has expired. Ask for a new one.");
        if (!safeEqual(order.codeHash, codeHash(keys, order.publicId, body.code))) throw fieldError("code", "That code is not correct.");
        return change(caller, async (tx, row) => {
          if (row.status !== "PENDING") return;
          if (!(await confirmOrder(tx, row, "CUSTOMER"))) throw new AppError("CONFLICT", "The time to confirm ran out and the products have been sold. Please order again.");
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/cancel",
      summary: "Cancel an order before it is sent. Anything paid is refunded.",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      body: z.object({ reason: optionalText(300) }),
      responses: { 200: { description: "Cancelled", schema: storeOrder } },
      handler: ({ body, ...caller }) => change(caller, (tx, order) => cancelOrder(tx, order, "CUSTOMER", body.reason ?? "Cancelled by the buyer")),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/bank-transfer",
      summary: "Tell staff the bank reference of a transfer",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      body: z.object({ reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,40}$/, "Enter the reference (UTR) from your bank, using letters and digits only.") }),
      responses: { 200: { description: "Saved for checking", schema: storeOrder } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, order) => {
          const sent = await tx.bankTransfer.findMany({ where: { orderId: order.id } });
          if (order.paymentMethod !== "BANK_TRANSFER" || order.status !== "PENDING" || sent.some(({ status }) => status === "SUBMITTED") || sent.length >= 10) {
            throw new AppError("CONFLICT", "A reference cannot be added to this order now. Refresh the page to see where it is.");
          }
          const { bankTransferDays } = await readSetting(tx, "checkout");
          const until = new Date(Date.now() + bankTransferDays * 86_400_000);
          await tx.bankTransfer.create({ data: { orderId: order.id, reference: body.reference, amountPaise: order.totalPaise } });
          // Time for staff to check their bank, without losing the stock meanwhile.
          await tx.order.update({ where: { id: order.id }, data: { reservedUntil: until } });
          await tx.stockReservation.updateMany({ where: { reference: order.reservationRef, status: "ACTIVE" }, data: { expiresAt: until } });
          await notifyStaff(tx, { template: "staff.attention", about: { order: order.publicId }, key: `transfer:${sent.length + 1}`, extra: { reason: "The buyer says the bank transfer was made. Check it under Bank transfers." } });
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/refund-details",
      summary: "Say where to send the refund of an order that was not paid online",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      body: z.object({ destination: refundDestination }),
      responses: { 200: { description: "Saved, encrypted", schema: storeOrder } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, order) => {
          const { count } = await tx.refund.updateMany({
            where: { orderId: order.id, method: "MANUAL", status: { in: ["REQUESTED", "APPROVED"] }, destinationEncrypted: null },
            data: { destinationEncrypted: encryptDestination(keys, order.publicId, body.destination) },
          });
          if (!count) throw new AppError("CONFLICT", "No refund of this order is waiting for these details.");
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/reorder",
      summary: "Put the products of an order into the cart again",
      access,
      rateLimit,
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "The cart", schema: cartView } },
      async handler({ res, ...caller }) {
        const { items } = found(await db.order.findFirst({ where: held(caller), include: { items: true } }), "order");
        return changeCart(services, caller, res, async (tx, cart) => {
          for (const { variantId, quantity } of items) {
            const existing = cart.items.find((item) => item.variantId === variantId);
            if (existing) await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: Math.max(existing.quantity, quantity) } });
            else if (cart.items.length + items.length <= MAX_CART_LINES * 2) await tx.cartItem.create({ data: { cartId: cart.id, variantId, quantity } });
          }
        });
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/orders/{id}/invoice",
      summary: "The invoice of an order",
      access,
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "Everything to print", schema: taxDocumentView } },
      handler: async (caller) => showInvoice(found(await db.invoice.findFirst({ where: { order: held(caller) }, include: invoiceInclude }), "invoice")),
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/orders/{id}/credit-notes/{noteId}",
      summary: "A credit note of an order",
      access,
      params: z.object({ id: publicId, noteId: publicId }),
      query: keyQuery,
      responses: { 200: { description: "Everything to print", schema: taxDocumentView } },
      handler: async (caller) => showCreditNote(found(await db.creditNote.findFirst({ where: { publicId: caller.params.noteId, order: held(caller) }, include: creditNoteInclude }), "credit note")),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/test-payments/{providerOrderId}",
      summary: "Pay with the test provider. Does not exist when a real provider is connected.",
      access: { kind: "public" },
      rateLimit,
      params: z.object({ providerOrderId: z.string().max(100) }),
      responses: { 204: { description: "The test provider has sent its message" } },
      async handler({ params }) {
        const { payments, config } = services;
        const known = await db.payment.findUnique({ where: { providerOrderId: params.providerOrderId } });
        if (!payments.simulate || config.production || !known) throw new AppError("NOT_FOUND", "We could not find this payment.");
        const { headers, body } = await payments.simulate(params.providerOrderId);
        const message = payments.readMessage(headers, body);
        if (message) await receiveMessage(services, message);
      },
    }),
  ];
}
