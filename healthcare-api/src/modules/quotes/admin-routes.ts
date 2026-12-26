import { dateTime, dayInput, idParams, listOf, optionalText, orNull, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { postalAddressView } from "../customers/address.js";
import { fieldError } from "../customers/helpers.js";
import { notify } from "../notifications/notify.js";
import { inRupees, shippingFor } from "../orders/money.js";
import { withoutTax } from "../pricing/prices.js";
import { addressOf, isPast, lockQuote, orderOf, priceQuote, quoteInclude, quoteOrder, quoteStatus, quoteSummary, quoteTotals, showSummary, type FullQuote } from "./quotes.js";

const MAX_DAYS_VALID = 365;
/** Keeps every total, with GST, within what the database can hold. */
const MAX_VALUE_PAISE = 1_500_000_000;

const assignee = orNull(z.object({ id: publicId, name: z.string() }));
const summaryView = z.object({ ...quoteSummary, business: z.object({ id: publicId, name: z.string() }), assignee }).openapi("QuoteSummary");
const detailView = summaryView
  .extend({
    customer: z.object({ name: z.string(), email: z.string() }),
    shipping: postalAddressView,
    buyerNote: z.string().nullable(),
    /** Shown to the buyer when the quote is sent. */
    staffNote: z.string().nullable(),
    /** Without GST. Empty until someone has set it. */
    shippingPaise: z.number().nullable(),
    /** What delivery costs by weight. */
    usualShippingPaise: z.number(),
    sentAt: dateTime.nullable(),
    /** Send it back with a change, so nobody overwrites or sends what they have not seen. */
    updatedAt: dateTime,
    items: z.array(
      z.object({
        /** The variant's ID. */
        id: publicId,
        product: z.object({ id: publicId, name: z.string() }),
        name: z.string(),
        sku: z.string(),
        quantity: z.number(),
        /** The buyer's normal price without GST when the quote was asked for. */
        listPricePaise: z.number(),
        unitPricePaise: z.number(),
        taxRate: z.number(),
        /** With GST. */
        mrpPaise: z.number(),
        /** Units that can be sold now. */
        available: z.number(),
        problem: z.string().nullable(),
      }),
    ),
    totals: quoteTotals,
    order: orNull(quoteOrder),
  })
  .openapi("Quote");

const showAssignee = ({ assignedStaff }: Pick<FullQuote, "assignedStaff">) => assignedStaff && { id: assignedStaff.publicId, name: assignedStaff.name };
const showBusiness = ({ organisation }: { organisation: { publicId: string; legalName: string } }) => ({ id: organisation.publicId, name: organisation.legalName });

async function show(tx: Transaction, quote: FullQuote) {
  const priced = await priceQuote(tx, quote);
  return {
    ...showSummary(quote),
    business: showBusiness(quote),
    assignee: showAssignee(quote),
    customer: quote.customer,
    shipping: addressOf(quote),
    buyerNote: quote.buyerNote,
    staffNote: quote.staffNote,
    shippingPaise: quote.shippingPaise,
    usualShippingPaise: shippingFor(priced.rules, { business: true, goodsPaise: priced.subtotalPaise, weightGrams: priced.weightGrams }),
    sentAt: quote.sentAt?.toISOString() ?? null,
    updatedAt: quote.updatedAt.toISOString(),
    items: quote.items.map(({ variantId, variant, ...item }) => {
      const line = priced.lines.find((row) => row.variant.id === variantId)!;
      return {
        ...item,
        id: variant.publicId,
        product: { id: variant.product.publicId, name: variant.product.name },
        name: variant.name,
        sku: variant.sku,
        mrpPaise: variant.mrpPaise,
        taxRate: line.taxRate,
        available: line.available,
        problem: line.problem,
      };
    }),
    // Once it is an order, the order decides.
    totals: quote.order ?? priced,
    order: orderOf(quote),
  };
}

export function quoteAdminRoutes({ db }: Services): RouteDefinition[] {
  const find = async (tx: Transaction, staff: StaffPrincipal, id: string): Promise<FullQuote> =>
    found(await tx.quote.findFirst({ where: { publicId: id, ...assignedScope(staff) }, include: quoteInclude }), "quote");

  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  type Change = { action: string; data: Prisma.QuoteUncheckedUpdateInput; changes: Record<string, unknown> };

  /** Changes a quote this employee may see, and records it. */
  const change = ({ staff, meta, params }: Caller, plan: (tx: Transaction, quote: FullQuote) => Promise<Change>) =>
    busyTransaction(db, async (tx) => {
      await lockQuote(tx, params.id);
      const quote = await find(tx, staff, params.id);
      const { action, data, changes } = await plan(tx, quote);
      const saved = await tx.quote.update({ where: { id: quote.id }, data, include: quoteInclude });
      await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "quote", id: quote.publicId }, changes });
      return show(tx, saved);
    });

  const assertOpen = ({ status }: FullQuote) => {
    if (status !== "REQUESTED" && status !== "SENT") throw new AppError("CONFLICT", "This quote is closed and can no longer be changed.");
  };
  const assertSeen = (quote: FullQuote, updatedAt: string) => {
    if (quote.updatedAt.getTime() !== new Date(updatedAt).getTime()) throw new AppError("CONFLICT", STALE);
  };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/quotes",
      summary: "List quotes, newest first",
      access: { kind: "staff", permission: "quotes:read" },
      query: z.object({ ...pageQuery, status: quoteStatus.optional(), assigned: z.enum(["me", "none"]).optional() }),
      responses: { 200: { description: "Quotes the caller may see", schema: listOf(summaryView) } },
      async handler({ staff, query }) {
        const { q, status, assigned, page, pageSize } = query;
        const where: Prisma.QuoteWhereInput = {
          AND: [
            assignedScope(staff),
            status ? { status } : {},
            assigned ? { assignedStaffId: assigned === "me" ? staff.id : null } : {},
            q ? { OR: [{ number: { contains: q } }, { organisation: { legalName: { contains: q } } }, { customer: { email: { contains: q } } }] } : {},
          ],
        };
        const include = { organisation: true, assignedStaff: quoteInclude.assignedStaff, items: { select: { id: true } } } as const;
        const [rows, total] = await Promise.all([db.quote.findMany({ where, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }), db.quote.count({ where })]);
        return { data: rows.map((row) => ({ ...showSummary(row), business: showBusiness(row), assignee: showAssignee(row) })), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/quotes/{id}",
      summary: "One quote with prices, stock and the order made from it",
      access: { kind: "staff", permission: "quotes:read" },
      params: idParams,
      responses: { 200: { description: "The quote", schema: detailView } },
      handler: async ({ staff, params }) => show(db, await find(db, staff, params.id)),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/quotes/{id}",
      summary: "Set prices, quantities, delivery and the last day. A sent quote must be sent again.",
      access: { kind: "staff", permission: "quotes:update" },
      params: idParams,
      body: z.object({
        updatedAt: dateTime,
        items: z.array(z.object({ id: publicId, unitPricePaise: z.number().int().min(1).max(1_000_000_000), quantity: z.number().int().min(1).max(1_000_000) })).max(200),
        shippingPaise: z.number().int().min(0).max(1_000_000_000).nullable(),
        validUntil: dayInput.nullable(),
        staffNote: optionalText(1000),
      }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { updatedAt, items, ...fields }, ...caller }) =>
        change(caller, async (tx, quote) => {
          assertOpen(quote);
          assertSeen(quote, updatedAt);
          const { lines } = await priceQuote(tx, quote);
          const changed: Record<string, unknown> = {};
          for (const [index, { id, unitPricePaise, quantity }] of items.entries()) {
            const item = quote.items.find(({ variant }) => variant.publicId === id);
            if (!item) throw fieldError(`items.${index}.id`, "This product is not part of the quote.");
            const { mrpPaise } = item.variant;
            const limit = withoutTax(mrpPaise, lines.find(({ variant }) => variant.id === item.variantId)!.taxRate);
            if (unitPricePaise > limit) throw fieldError(`items.${index}.unitPricePaise`, `With GST, the price cannot be above the MRP of ${inRupees(mrpPaise)}.`);
            if (unitPricePaise === item.unitPricePaise && quantity === item.quantity) continue;
            await tx.quoteItem.update({ where: { id: item.id }, data: { unitPricePaise, quantity } });
            changed[item.variant.sku] = { from: { unitPricePaise: item.unitPricePaise, quantity: item.quantity }, to: { unitPricePaise, quantity } };
          }
          return {
            action: "quote.updated",
            data: { ...fields, status: "REQUESTED", sentAt: null },
            changes: {
              ...changed,
              shippingPaise: { from: quote.shippingPaise, to: fields.shippingPaise },
              validUntil: { from: quote.validUntil && toDay(quote.validUntil), to: fields.validUntil && toDay(fields.validUntil) },
            },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/quotes/{id}/send",
      summary: "Send a quote to the buyer, who can then accept it",
      access: { kind: "staff", permission: "quotes:approve" },
      params: idParams,
      body: z.object({ updatedAt: dateTime }),
      responses: { 200: { description: "Sent", schema: detailView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, quote) => {
          if (quote.status !== "REQUESTED") throw new AppError("CONFLICT", "Only a quote that is waiting can be sent. Refresh the page.");
          assertSeen(quote, body.updatedAt);
          if (quote.shippingPaise === null) throw fieldError("shippingPaise", "Set the delivery charge first. It can be 0.");
          if (!quote.validUntil || isPast(quote)) throw fieldError("validUntil", "Set the last day to accept, from today on.");
          if (quote.validUntil.getTime() - indiaDate().getTime() > MAX_DAYS_VALID * 86_400_000) throw fieldError("validUntil", "Choose a day within one year.");
          const { subtotalPaise, shippingPaise, totalPaise } = await priceQuote(tx, quote);
          if (subtotalPaise + shippingPaise > MAX_VALUE_PAISE) throw new AppError("CONFLICT", "This quote is too large for one order. Lower the quantities.");
          const sentAt = new Date();
          await notify(tx, { template: "quote.sent", about: { quote: quote.publicId }, to: { email: quote.customer.email }, key: sentAt.toISOString() });
          return { action: "quote.sent", data: { status: "SENT", sentAt }, changes: { totalPaise, validUntil: toDay(quote.validUntil) } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/quotes/{id}/decline",
      summary: "Decline a quote request, or take back a sent quote",
      access: { kind: "staff", permission: "quotes:update" },
      params: idParams,
      body: z.object({ reason: text(1000) }),
      responses: { 200: { description: "Declined", schema: detailView } },
      handler: ({ body: { reason }, ...caller }) =>
        change(caller, async (tx, quote) => {
          assertOpen(quote);
          await notify(tx, { template: "quote.declined", about: { quote: quote.publicId }, to: { email: quote.customer.email }, extra: { reason } });
          return { action: "quote.declined", data: { status: "DECLINED", staffNote: reason }, changes: { status: { from: quote.status, to: "DECLINED" }, reason } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/quotes/{id}/assign",
      summary: "Give a quote to an employee, or to nobody",
      access: { kind: "staff", permission: "quotes:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, quote) => {
          const person = body.employeeId ? await findAssignee(tx, caller.staff, body.employeeId, "quotes") : null;
          return {
            action: "quote.assigned",
            data: { assignedStaffId: person?.id ?? null },
            changes: { assignee: { from: quote.assignedStaff?.publicId ?? null, to: person?.publicId ?? null } },
          };
        }),
    }),
  ];
}
