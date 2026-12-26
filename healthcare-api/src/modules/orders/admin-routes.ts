import { dateTime, day, idParams, listOf, orNull, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, staffActor } from "../access/actor.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { refundRow, refundRowInclude, showRefund, showTransfer, transferInclude, transferRow } from "../payments/views.js";
import { refundable } from "../payments/refunds.js";
import { confirmReservations } from "../stock/stock.js";
import { dispatchOrder, pickingList, takeBack } from "./dispatch.js";
import { cancelOrder, deliverOrder, holdAgain, lockOrder } from "./lifecycle.js";
import { orderFields, orderInclude, orderItemView, orderStatus, paymentMethod, showOrder, type FullOrder } from "./views.js";

const person = orNull(z.object({ id: publicId, name: z.string() }));
const orderRow = z
  .object({
    id: publicId,
    number: z.string(),
    status: orderStatus,
    paymentMethod,
    paid: z.boolean(),
    buyer: z.string(),
    business: z.boolean(),
    city: z.string(),
    totalPaise: z.number(),
    units: z.number(),
    assignee: person,
    attention: z.string().nullable(),
    createdAt: dateTime,
  })
  .openapi("AdminOrderRow");
const adminOrder = z
  .object({
    ...orderFields,
    organisationId: publicId.nullable(),
    assignee: person,
    attention: z.string().nullable(),
    items: z.array(orderItemView.extend({ refundableQuantity: z.number(), refundablePaise: z.number() })),
    history: z.array(z.object({ status: orderStatus, note: z.string().nullable(), by: z.string(), createdAt: dateTime })),
    notes: z.array(z.object({ id: publicId, body: z.string(), by: z.string(), createdAt: dateTime })),
    /** Batches to pack, or those that were sent. */
    picking: z.array(z.object({ itemId: publicId, batchNumber: z.string(), expiresOn: day, quantity: z.number(), problem: z.string().nullable() })),
    refunds: z.array(refundRow),
    transfers: z.array(transferRow),
    refundablePaise: z.number(),
    shippingRefundablePaise: z.number(),
    /** What the state of the order allows. The person also needs the permission. */
    can: z.object({ cancel: z.boolean(), reallocate: z.boolean(), dispatch: z.boolean(), deliver: z.boolean(), undelivered: z.boolean(), addTransfer: z.boolean(), refund: z.boolean() }),
  })
  .openapi("AdminOrder");

const rowInclude = { addresses: { where: { kind: "SHIPPING" } }, items: { select: { quantity: true } }, payment: { select: { status: true } }, assignedStaff: true } satisfies Prisma.OrderInclude;

export function orderAdminRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  const scoped = ({ staff, params }: Omit<Caller, "meta">): Prisma.OrderWhereInput => ({ publicId: params.id, ...assignedScope(staff) });

  async function show(tx: Transaction, where: Prisma.OrderWhereInput) {
    const order = found(
      await tx.order.findFirst({
        where,
        include: {
          ...orderInclude,
          organisation: { select: { publicId: true } },
          assignedStaff: true,
          history: { include: { staff: true }, orderBy: { id: "desc" } },
          notes: { include: { staff: true }, orderBy: { id: "desc" } },
          refunds: { include: refundRowInclude, orderBy: { id: "desc" } },
          bankTransfers: { include: transferInclude, orderBy: { id: "desc" } },
        },
      }),
      "order",
    );
    const base = showOrder(order);
    const picking = await pickingList(tx, order);
    const left = refundable(order);
    const paid = order.payment?.status === "PAID";
    const leftFor = (item: string | null) => left.find((line) => line.item === item)!;
    return {
      ...base,
      organisationId: order.organisation?.publicId ?? null,
      assignee: order.assignedStaff && { id: order.assignedStaff.publicId, name: order.assignedStaff.name },
      attention: order.attention,
      items: base.items.map((item) => ({ ...item, refundableQuantity: paid ? leftFor(item.id).quantity : 0, refundablePaise: paid ? leftFor(item.id).amountPaise : 0 })),
      history: order.history.map((row) => ({ ...row, by: row.staff?.name ?? (row.actorType === "CUSTOMER" ? "The buyer" : "System"), createdAt: row.createdAt.toISOString() })),
      notes: order.notes.map((row) => ({ id: row.publicId, body: row.body, by: row.staff.name, createdAt: row.createdAt.toISOString() })),
      picking,
      refunds: order.refunds.map(showRefund),
      transfers: order.bankTransfers.map(showTransfer),
      refundablePaise: paid ? order.payment!.amountPaise - order.payment!.refundedPaise : 0,
      shippingRefundablePaise: paid ? leftFor(null).amountPaise : 0,
      can: {
        cancel: order.status === "PENDING" || order.status === "CONFIRMED",
        reallocate: order.status === "CONFIRMED",
        dispatch: order.status === "CONFIRMED" && picking.every(({ problem }) => !problem),
        deliver: order.status === "DISPATCHED",
        undelivered: order.status === "DISPATCHED",
        addTransfer: order.paymentMethod === "BANK_TRANSFER" && !paid && order.status !== "CANCELLED",
        refund: paid && order.payment!.refundedPaise < order.payment!.amountPaise && (order.status === "DELIVERED" || order.status === "DISPATCHED" || order.status === "UNDELIVERED"),
      },
    };
  }

  /** Changes an order this employee may see, and records it. */
  const change = (caller: Caller, action: string, work: (tx: Transaction, order: FullOrder) => Promise<Record<string, unknown> | void>) =>
    busyTransaction(db, async (tx) => {
      const order = await lockOrder(tx, scoped(caller));
      const changes = await work(tx, order);
      await writeAudit(tx, caller.meta, { actor: staffActor(caller.staff), action, entity: { type: "order", id: order.publicId }, ...(changes && { changes }) });
      return show(tx, { id: order.id });
    });

  const update = { kind: "staff", permission: "orders:update" } as const;
  const responses = { 200: { description: "Saved", schema: adminOrder } };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/orders",
      summary: "Orders, newest first",
      access: { kind: "staff", permission: "orders:read" },
      query: z.object({
        ...pageQuery,
        status: orderStatus.optional(),
        method: paymentMethod.optional(),
        assigned: z.enum(["me", "none"]).optional(),
        attention: z.enum(["true"]).optional(),
        business: z.enum(["true", "false"]).optional(),
      }),
      responses: { 200: { description: "Only orders this employee may see", schema: listOf(orderRow) } },
      async handler({ staff, query }) {
        const { q, status, method, assigned, attention, business, page, pageSize } = query;
        const where: Prisma.OrderWhereInput = {
          AND: [
            assignedScope(staff),
            // Checkouts that were never finished only show up when asked for.
            status ? { status } : q ? {} : { status: { not: "EXPIRED" } },
            method ? { paymentMethod: method } : {},
            assigned ? { assignedStaffId: assigned === "me" ? staff.id : null } : {},
            attention ? { attention: { not: null } } : {},
            business ? { organisationId: business === "true" ? { not: null } : null } : {},
            q
              ? { OR: [{ number: { startsWith: q } }, { email: { startsWith: q } }, { phone: { contains: q } }, { businessName: { contains: q } }, { addresses: { some: { name: { contains: q } } } }] }
              : {},
          ],
        };
        const [rows, total] = await Promise.all([db.order.findMany({ where, include: rowInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }), db.order.count({ where })]);
        return {
          data: rows.map((row) => ({
            ...row,
            id: row.publicId,
            paid: row.payment?.status === "PAID",
            buyer: row.businessName ?? row.addresses[0]!.name,
            business: row.organisationId !== null,
            city: row.addresses[0]!.city,
            units: row.items.reduce((sum, { quantity }) => sum + quantity, 0),
            assignee: row.assignedStaff && { id: row.assignedStaff.publicId, name: row.assignedStaff.name },
            createdAt: row.createdAt.toISOString(),
          })),
          meta: { page, pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/orders/{id}",
      summary: "One order with its history, notes, batches and money",
      access: { kind: "staff", permission: "orders:read" },
      params: idParams,
      responses: { 200: { description: "The order", schema: adminOrder } },
      handler: (caller) => show(db, scoped(caller)),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/assign",
      summary: "Give an order to an employee, or to nobody",
      access: { kind: "staff", permission: "orders:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: z.object({ assignee: person }) } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const order = await lockOrder(tx, scoped(caller));
          const before = order.assignedStaffId && (await tx.staffUser.findUnique({ where: { id: order.assignedStaffId } }));
          const assignee = body.employeeId ? await findAssignee(tx, caller.staff, body.employeeId, "orders") : null;
          await tx.order.update({ where: { id: order.id }, data: { assignedStaffId: assignee?.id ?? null } });
          await writeAudit(tx, caller.meta, {
            actor: staffActor(caller.staff),
            action: "order.assigned",
            entity: { type: "order", id: order.publicId },
            changes: { assignee: { from: before ? before.publicId : null, to: assignee?.publicId ?? null } },
          });
          return { assignee: assignee && { id: assignee.publicId, name: assignee.name } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/notes",
      summary: "Add a note that only staff can see",
      access: update,
      params: idParams,
      body: z.object({ body: text(2000) }),
      responses,
      handler: ({ body, ...caller }) =>
        change(caller, "order.note_added", async (tx, order) => {
          await tx.orderNote.create({ data: { orderId: order.id, staffId: caller.staff.id, body: body.body } });
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/attention",
      summary: "Say that the open point of an order has been dealt with",
      access: update,
      params: idParams,
      responses,
      handler: (caller) =>
        change(caller, "order.attention_cleared", async (tx, order) => {
          await tx.order.update({ where: { id: order.id }, data: { attention: null } });
          return { attention: { from: order.attention, to: null } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/cancel",
      summary: "Cancel an order before it is sent. Anything paid is refunded.",
      access: update,
      params: idParams,
      body: z.object({ reason: text(300) }),
      responses,
      handler: ({ body, ...caller }) =>
        change(caller, "order.cancelled", async (tx, order) => {
          await cancelOrder(tx, order, { staffId: caller.staff.id }, body.reason);
          return { reason: body.reason };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/reallocate",
      summary: "Choose the batches again, for example after one was blocked",
      access: update,
      params: idParams,
      responses,
      handler: (caller) =>
        change(caller, "order.batches_changed", async (tx, order) => {
          if (order.status !== "CONFIRMED") throw new AppError("CONFLICT", "Batches can only be changed before the order is sent.");
          if (!(await holdAgain(tx, order, new Date()))) throw new AppError("CONFLICT", "There is not enough stock in other batches. Receive stock first, or cancel the order.");
          await confirmReservations(tx, order.reservationRef);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/dispatch",
      summary: "Send an order: book the courier or type its details, take the stock out and issue the invoice",
      access: update,
      params: idParams,
      body: z.union([
        z.object({ courier: z.literal(true) }),
        z.object({
          courier: z.literal(false),
          courierName: text(100),
          trackingNumber: text(100),
          trackingUrl: z.string().trim().max(300).nullable().transform((value) => value || null).refine((value) => value === null || /^https:\/\/[^\s<>"]+$/.test(value), "Enter an address that starts with https://."),
        }),
      ]),
      responses,
      async handler({ body, ...caller }) {
        const id = await dispatchOrder(services, scoped(caller), caller.staff.id, body, (tx, order) =>
          writeAudit(tx, caller.meta, { actor: staffActor(caller.staff), action: "order.dispatched", entity: { type: "order", id: order.publicId }, changes: { booked: body.courier } }),
        );
        return show(db, { publicId: id });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/delivered",
      summary: "Mark a sent order as delivered. A cash order counts as paid.",
      access: update,
      params: idParams,
      responses,
      handler: (caller) => change(caller, "order.delivered", (tx, order) => deliverOrder(tx, order, { staffId: caller.staff.id })),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/undelivered",
      summary: "Take back an order the courier could not deliver",
      access: update,
      params: idParams,
      body: z.object({ items: z.array(z.object({ itemId: publicId, sellable: z.number().int().min(0), discarded: z.number().int().min(0) })).min(1).max(100) }),
      responses,
      handler: ({ body, ...caller }) =>
        change(caller, "order.undelivered", async (tx, order) => {
          await takeBack(tx, order, caller.staff.id, body.items);
          return { items: body.items };
        }),
    }),
  ];
}
