import { idParams, listOf, optionalText, orNull, pageOf, pageQuery, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { lockCart } from "../cart/cart.js";
import { buyerOf, priceLines, type PricedLine } from "../cart/pricing.js";
import { postalAddress, postalAddressView } from "../customers/address.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { notifyStaff } from "../notifications/notify.js";
import { assertDelivered } from "../orders/delivery.js";
import { documentNumber } from "../orders/holder.js";
import { once } from "../orders/idempotency.js";
import { createOrder, startPayment } from "../orders/place.js";
import { loadPrices, quantityProblem } from "../pricing/prices.js";
import { addressOf, agreedPrices, isPast, lockQuote, orderOf, priceQuote, quoteInclude, quoteOrder, quoteSummary, quoteTotals, showSummary, statusOf, type FullQuote } from "./quotes.js";

const summaryView = z.object(quoteSummary).openapi("StoreQuoteSummary");
const detailView = summaryView
  .extend({
    buyerNote: z.string().nullable(),
    /** The latest message from staff. */
    message: z.string().nullable(),
    shipping: postalAddressView,
    items: z.array(
      z.object({
        variantId: publicId,
        product: z.object({ name: z.string(), slug: z.string() }),
        name: z.string(),
        sku: z.string(),
        quantity: z.number(),
        /** The buyer's normal price without GST when the quote was asked for. */
        listPricePaise: z.number(),
        /** The offered price without GST. Empty until the quote is sent. */
        unitPricePaise: z.number().nullable(),
        /** Why it cannot be ordered at this moment. */
        problem: z.string().nullable(),
      }),
    ),
    /** Only while the quote can be accepted, or once it is an order. */
    totals: orNull(quoteTotals),
    order: orNull(quoteOrder),
    canAccept: z.boolean(),
    canDecline: z.boolean(),
  })
  .openapi("StoreQuote");

const acceptedView = z.object({ ...quoteOrder.shape, window: orNull(z.object({ provider: z.string(), providerOrderId: z.string() })) }).openapi("AcceptedQuote");

type BusinessCustomer = CustomerPrincipal & { business: NonNullable<CustomerPrincipal["business"]> };
function forBusiness(customer: CustomerPrincipal): BusinessCustomer {
  if (!customer.business) throw new AppError("FORBIDDEN", "Quotes are for approved business accounts.");
  return customer as BusinessCustomer;
}
const ownedBy = (customer: CustomerPrincipal) => ({ organisationId: forBusiness(customer).business.id });

export function quoteStoreRoutes(services: Services): RouteDefinition[] {
  const { db, logger } = services;

  const find = async (tx: Transaction, customer: CustomerPrincipal, id: string): Promise<FullQuote> =>
    found(await tx.quote.findFirst({ where: { publicId: id, ...ownedBy(customer) }, include: quoteInclude }), "quote");

  async function show(quote: FullQuote) {
    const status = statusOf(quote);
    const open = status === "SENT";
    const priced = open ? await priceQuote(db, quote) : null;
    const { order } = quote;
    // Staff may have typed prices already. The buyer sees them once the quote has been sent.
    const offered = quote.sentAt !== null;
    return {
      ...showSummary(quote),
      validUntil: offered ? showSummary(quote).validUntil : null,
      buyerNote: quote.buyerNote,
      message: offered || status === "DECLINED" ? quote.staffNote : null,
      shipping: addressOf(quote),
      items: quote.items.map(({ variant, variantId, quantity, listPricePaise, unitPricePaise }) => ({
        variantId: variant.publicId,
        product: { name: variant.product.name, slug: variant.product.slug },
        name: variant.name,
        sku: variant.sku,
        quantity,
        listPricePaise,
        unitPricePaise: offered ? unitPricePaise : null,
        problem: priced?.lines.find((line) => line.variant.id === variantId)?.problem ?? null,
      })),
      totals: order ?? priced,
      order: orderOf(quote),
      canAccept: open && priced!.lines.every(({ problem }) => problem === null),
      canDecline: open || status === "REQUESTED",
    };
  }

  /** Stock and the quote limit do not matter yet, but the products and quantities must be ones we sell. */
  async function assertSellable(tx: Transaction, customer: CustomerPrincipal, lines: PricedLine[]) {
    const prices = await loadPrices(tx, buyerOf(customer), lines.map(({ variant }) => variant.id));
    for (const { variant, quantity } of lines) {
      const price = prices.get(variant.id);
      const onSale = price && price.taxRateBasisPoints !== null && variant.archivedAt === null && variant.product.status === "PUBLISHED";
      const problem = onSale ? quantityProblem(price, quantity) : "This product is not available right now. Remove it to continue.";
      if (problem) throw new AppError("CONFLICT", `${variant.product.name}: ${problem}`);
    }
  }

  return [
    defineRoute({
      method: "post",
      path: "/v1/store/quotes",
      summary: "Ask for a quote for everything in the cart. The cart is emptied.",
      access: { kind: "customer" },
      rateLimit: { limit: 30, windowSeconds: 3600 },
      body: z.object({ idempotencyKey: z.uuid(), shipping: postalAddress, note: optionalText(500) }),
      responses: { 201: { description: "The quote. Sending the same key again returns the same one.", schema: detailView } },
      async handler({ customer, body: { idempotencyKey, ...body } }) {
        const { business } = forBusiness(customer);
        await assertDelivered(services, body.shipping.pincode);
        const { id } = await once(db, { caller: customer.publicId, operation: "quote", key: idempotencyKey, body }, async (tx, quoteId) => {
          const cart = await lockCart(tx, { customer, guest: null });
          if (!cart?.items.length) throw new AppError("CONFLICT", "Your cart is empty.");
          const { lines } = await priceLines(tx, { buyer: buyerOf(customer), lines: cart.items });
          await assertSellable(tx, customer, lines);
          const { assignedStaffId } = await tx.organisation.findUniqueOrThrow({ where: { id: business.id } });
          await tx.quote.create({
            data: {
              publicId: quoteId,
              number: documentNumber("QT"),
              organisationId: business.id,
              customerId: customer.id,
              assignedStaffId,
              address: body.shipping,
              buyerNote: body.note,
              items: { create: lines.map(({ variant, quantity, unitPricePaise }) => ({ variantId: variant.id, quantity, listPricePaise: unitPricePaise, unitPricePaise })) },
            },
          });
          await tx.cart.delete({ where: { id: cart.id } });
          await notifyStaff(tx, { template: "staff.new_quote", about: { quote: quoteId } });
        });
        return show(await find(db, customer, id));
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/quotes",
      summary: "Quotes of the customer's business, newest first",
      access: { kind: "customer" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: { 200: { description: "Quotes asked for by anyone in the business", schema: listOf(summaryView) } },
      async handler({ customer, query }) {
        const where = ownedBy(customer);
        const [rows, total] = await Promise.all([
          db.quote.findMany({ where, include: { items: { select: { id: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          db.quote.count({ where }),
        ]);
        return { data: rows.map((row) => ({ ...showSummary(row), validUntil: row.sentAt && showSummary(row).validUntil })), meta: { ...query, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/quotes/{id}",
      summary: "One quote. Offered prices appear once it has been sent.",
      access: { kind: "customer" },
      params: idParams,
      responses: { 200: { description: "The quote", schema: detailView } },
      handler: async ({ customer, params }) => show(await find(db, customer, params.id)),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/quotes/{id}/accept",
      summary: "Accept a quote and place the order",
      access: { kind: "customer" },
      rateLimit: { limit: 30, windowSeconds: 3600 },
      params: idParams,
      body: z.object({
        idempotencyKey: z.uuid(),
        /** Empty means the same as the delivery address. */
        billing: orNull(postalAddress),
        paymentMethod: z.enum(["ONLINE", "BANK_TRANSFER"], "Choose how to pay."),
        /** The total the buyer saw. */
        expectedTotalPaise: z.number().int(),
      }),
      responses: { 200: { description: "The order, and the payment window when paying online", schema: acceptedView } },
      async handler({ customer, params, body: { idempotencyKey, ...body } }) {
        forBusiness(customer);
        const accepted = await once(db, { caller: customer.publicId, operation: "quote-accept", key: idempotencyKey, body: [params.id, body] }, async (tx, orderId) => {
          await lockQuote(tx, params.id);
          const quote = await find(tx, customer, params.id);
          if (quote.status === "ACCEPTED") throw new AppError("CONFLICT", "This quote has already been accepted.");
          if (statusOf(quote) === "EXPIRED") throw new AppError("CONFLICT", "This quote has expired. Please ask for a new one.");
          if (quote.status !== "SENT") throw new AppError("CONFLICT", "This quote cannot be accepted now. Refresh the page to see its latest state.");
          const shipping = addressOf(quote);
          await createOrder(tx, {
            id: orderId,
            customer,
            buyer: { email: customer.email, phone: shipping.phone },
            lines: quote.items.map(({ variantId, quantity }) => ({ variantId, quantity })),
            couponCode: null,
            agreed: { ...agreedPrices(quote), quoteId: quote.id },
            shipping,
            billing: body.billing ?? shipping,
            paymentMethod: body.paymentMethod,
            note: quote.buyerNote,
            expectedTotalPaise: body.expectedTotalPaise,
          });
          await tx.quote.update({ where: { id: quote.id }, data: { status: "ACCEPTED" } });
        });
        const order = await db.order.findUniqueOrThrow({ where: { publicId: accepted.id } });

        // The order exists now. When the payment company cannot be reached, the buyer pays from the order page.
        const window =
          body.paymentMethod === "ONLINE"
            ? await startPayment(services, order.publicId).catch((error: unknown) => {
                logger.error({ err: error, order: order.publicId }, "A payment could not be started");
                return null;
              })
            : null;
        return { id: order.publicId, number: order.number, window };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/quotes/{id}/decline",
      summary: "Decline a quote, or take back a request",
      access: { kind: "customer" },
      params: idParams,
      body: z.object({ reason: optionalText(400) }),
      responses: { 200: { description: "Declined", schema: detailView } },
      async handler({ customer, params, body: { reason } }) {
        await busyTransaction(db, async (tx) => {
          await lockQuote(tx, params.id);
          const quote = await find(tx, customer, params.id);
          if (quote.status !== "REQUESTED" && (quote.status !== "SENT" || isPast(quote))) throw new AppError("CONFLICT", "This quote can no longer be declined.");
          // Staff read the reason below the buyer's first message.
          const buyerNote = reason ? [quote.buyerNote, `Reason for declining: ${reason}`].filter(Boolean).join("\n\n") : quote.buyerNote;
          await tx.quote.update({ where: { id: quote.id }, data: { status: "DECLINED", buyerNote } });
        });
        return show(await find(db, customer, params.id));
      },
    }),
  ];
}
