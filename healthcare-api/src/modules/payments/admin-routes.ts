import { idParams, listOf, optionalText, pageOf, pageQuery, paise, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { assignedScope, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { isDuplicate } from "../customers/helpers.js";
import { notify } from "../notifications/notify.js";
import { lockOrder, recordPayment } from "../orders/lifecycle.js";
import type { FullOrder } from "../orders/views.js";
import { decryptDestination, refundDestination } from "./destination.js";
import { createRefund, refundDone, startRefund } from "./refunds.js";
import { refundRow, refundRowInclude, showRefund, showTransfer, transferInclude, transferRow } from "./views.js";

const reference = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,40}$/, "Enter the bank reference (UTR), using letters and digits only.");

export function paymentAdminRoutes({ db, keys }: Services): RouteDefinition[] {
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  const ofOrder = (staff: StaffPrincipal) => ({ order: assignedScope(staff) });
  const record = (tx: Transaction, { staff, meta }: Caller, action: string, entity: { type: string; id: string }, changes?: Record<string, unknown>) =>
    writeAudit(tx, meta, { actor: staffActor(staff), action, entity, ...(changes && { changes }) });

  const transferView = async (tx: Transaction, id: bigint) => showTransfer(await tx.bankTransfer.findUniqueOrThrow({ where: { id }, include: transferInclude }));
  const refundView = async (tx: Transaction, id: bigint) => showRefund(await tx.refund.findUniqueOrThrow({ where: { id }, include: refundRowInclude }));

  /** Loads a refund with its order locked, so two decisions cannot cross. */
  async function lockRefund(tx: Transaction, { staff, params }: Caller) {
    const { orderId } = found(await tx.refund.findFirst({ where: { publicId: params.id, ...ofOrder(staff) } }), "refund");
    const order = await lockOrder(tx, { id: orderId });
    return { order, refund: await tx.refund.findUniqueOrThrow({ where: { publicId: params.id } }) };
  }

  /** Marks a transfer as received and lets the order go ahead. */
  async function confirmTransfer(tx: Transaction, caller: Caller, order: FullOrder, transfer: { id: bigint; publicId: string; reference: string }) {
    if (order.payment?.status === "PAID") throw new AppError("CONFLICT", "This order is already paid.");
    try {
      await tx.bankTransfer.update({ where: { id: transfer.id }, data: { status: "CONFIRMED", confirmedReference: transfer.reference, decidedById: caller.staff.id, decidedAt: new Date() } });
    } catch (error) {
      if (isDuplicate(error)) throw new AppError("CONFLICT", "This bank reference has already paid for another order.");
      throw error;
    }
    await recordPayment(tx, order, { providerPaymentId: null, amountPaise: order.totalPaise }, { staffId: caller.staff.id });
    await record(tx, caller, "bank_transfer.confirmed", { type: "order", id: order.publicId }, { reference: transfer.reference });
    return transferView(tx, transfer.id);
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/bank-transfers",
      summary: "Bank transfers reported by businesses, waiting ones first",
      access: { kind: "staff", permission: "bank_transfers:read" },
      query: z.object({ ...pageQuery, status: z.enum(["SUBMITTED", "CONFIRMED", "REJECTED"]).optional() }),
      responses: { 200: { description: "Transfers", schema: listOf(transferRow) } },
      async handler({ staff, query }) {
        const { q, status, page, pageSize } = query;
        const where: Prisma.BankTransferWhereInput = {
          AND: [ofOrder(staff), status ? { status } : {}, q ? { OR: [{ reference: { startsWith: q } }, { order: { number: { startsWith: q } } }, { order: { businessName: { contains: q } } }] } : {}],
        };
        const [rows, total] = await Promise.all([db.bankTransfer.findMany({ where, include: transferInclude, orderBy: [{ status: "asc" }, { id: "desc" }], ...pageOf(query) }), db.bankTransfer.count({ where })]);
        return { data: rows.map(showTransfer), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/bank-transfers",
      summary: "Record a transfer that staff found in the bank account, and confirm it",
      access: { kind: "staff", permission: "bank_transfers:update" },
      params: idParams,
      body: z.object({ reference }),
      responses: { 201: { description: "Confirmed", schema: transferRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const order = await lockOrder(tx, { publicId: caller.params.id, ...assignedScope(caller.staff) });
          if (order.paymentMethod !== "BANK_TRANSFER") throw new AppError("CONFLICT", "This order is not paid by bank transfer.");
          const transfer = await tx.bankTransfer.create({ data: { orderId: order.id, reference: body.reference, amountPaise: order.totalPaise } });
          // One arrival settles the order, so a reference that was still waiting needs no answer.
          await tx.bankTransfer.updateMany({ where: { orderId: order.id, status: "SUBMITTED", id: { not: transfer.id } }, data: { status: "REJECTED", decidedById: caller.staff.id, decidedAt: new Date() } });
          return confirmTransfer(tx, caller, order, transfer);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/bank-transfers/{id}/confirm",
      summary: "Confirm that the full amount has arrived",
      access: { kind: "staff", permission: "bank_transfers:update" },
      params: idParams,
      responses: { 200: { description: "Confirmed", schema: transferRow } },
      handler: (caller) =>
        busyTransaction(db, async (tx) => {
          const { orderId } = found(await tx.bankTransfer.findFirst({ where: { publicId: caller.params.id, ...ofOrder(caller.staff) } }), "bank transfer");
          const order = await lockOrder(tx, { id: orderId });
          const transfer = await tx.bankTransfer.findUniqueOrThrow({ where: { publicId: caller.params.id } });
          if (transfer.status !== "SUBMITTED") throw new AppError("CONFLICT", STALE);
          return confirmTransfer(tx, caller, order, transfer);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/bank-transfers/{id}/reject",
      summary: "Say that no such transfer arrived. The buyer can send another reference.",
      access: { kind: "staff", permission: "bank_transfers:update" },
      params: idParams,
      body: z.object({ note: text(500) }),
      responses: { 200: { description: "Rejected", schema: transferRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const { orderId } = found(await tx.bankTransfer.findFirst({ where: { publicId: caller.params.id, ...ofOrder(caller.staff) } }), "bank transfer");
          const order = await lockOrder(tx, { id: orderId });
          const changed = await tx.bankTransfer.updateMany({ where: { publicId: caller.params.id, status: "SUBMITTED" }, data: { status: "REJECTED", note: body.note, decidedById: caller.staff.id, decidedAt: new Date() } });
          if (!changed.count) throw new AppError("CONFLICT", STALE);
          const transfer = await tx.bankTransfer.findUniqueOrThrow({ where: { publicId: caller.params.id } });
          await notify(tx, { template: "order.transfer_rejected", about: { order: order.publicId }, key: transfer.publicId, to: { email: order.email } });
          await record(tx, caller, "bank_transfer.rejected", { type: "order", id: order.publicId }, { reference: transfer.reference, note: body.note });
          return transferView(tx, transfer.id);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/refunds",
      summary: "Refunds, newest first",
      access: { kind: "staff", permission: "refunds:read" },
      query: z.object({ ...pageQuery, status: z.enum(["REQUESTED", "APPROVED", "COMPLETED", "REJECTED"]).optional(), stuck: z.enum(["true"]).optional() }),
      responses: { 200: { description: "Refunds", schema: listOf(refundRow) } },
      async handler({ staff, query }) {
        const { q, status, stuck, page, pageSize } = query;
        const where: Prisma.RefundWhereInput = {
          AND: [ofOrder(staff), status ? { status } : {}, stuck ? { status: "APPROVED", method: "ORIGINAL", nextAttemptAt: null } : {}, q ? { order: { OR: [{ number: { startsWith: q } }, { email: { startsWith: q } }] } } : {}],
        };
        const [rows, total] = await Promise.all([db.refund.findMany({ where, include: refundRowInclude, orderBy: { id: "desc" }, ...pageOf(query) }), db.refund.count({ where })]);
        return { data: rows.map(showRefund), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/orders/{id}/refunds",
      summary: "Start a refund for items, delivery or an amount. Above the approval limit it waits for a second person.",
      access: { kind: "staff", permission: "refunds:create" },
      params: idParams,
      body: z
        .object({
          reason: text(500),
          items: z.array(z.object({ itemId: publicId, quantity: z.number().int().min(1) })).max(100).default([]),
          shipping: z.boolean().default(false),
          amountPaise: paise.optional(),
        })
        .refine(({ items, shipping, amountPaise }) => (amountPaise !== undefined) !== (items.length > 0 || shipping), "Choose items and delivery, or enter an amount."),
      responses: { 201: { description: "Started, or waiting for approval", schema: refundRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const order = await lockOrder(tx, { publicId: caller.params.id, ...assignedScope(caller.staff) });
          // The refund of a cancelled order can have been refused, and is then started again here.
          if (!order.dispatchedAt && order.status !== "CANCELLED") throw new AppError("CONFLICT", "This order has not been sent yet. Cancel it instead, and everything paid is refunded.");
          const items = body.items.map(({ itemId, quantity }) => ({ orderItemId: found(order.items.find(({ publicId: id }) => id === itemId), "product in this order").id, quantity }));
          if (new Set(items.map(({ orderItemId }) => orderItemId)).size !== items.length) throw new AppError("VALIDATION_FAILED", "Each product can be chosen only once.");
          const refund = await createRefund(tx, {
            order,
            reason: body.reason,
            requestedBy: caller.staff,
            ...(body.amountPaise !== undefined ? { amountPaise: body.amountPaise } : { items, shipping: body.shipping }),
          });
          await record(tx, caller, "refund.requested", { type: "refund", id: refund.publicId }, { order: order.number, amountPaise: refund.amountPaise, status: refund.status });
          return refundView(tx, refund.id);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/refunds/{id}/approve",
      summary: "Let a refund go ahead. It must be a different person from the one who asked.",
      access: { kind: "staff", permission: "refunds:approve" },
      params: idParams,
      body: z.object({ note: optionalText(500) }),
      responses: { 200: { description: "Approved", schema: refundRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const { order, refund } = await lockRefund(tx, caller);
          if (refund.status !== "REQUESTED") throw new AppError("CONFLICT", STALE);
          const own = refund.requestedById === caller.staff.id;
          if (own) {
            // Protected rule 6: only a Superadmin who has nobody else to ask, and never without a reason.
            const others = await tx.staffUser.count({ where: { id: { not: caller.staff.id }, status: "ACTIVE", role: { permissions: { some: { permission: { key: "refunds:approve" } } } }, OR: [{ role: { needsModules: false } }, { modules: { some: { module: "refunds" } } }] } });
            if (caller.staff.role !== "superadmin" || others > 0) throw new AppError("FORBIDDEN", "You asked for this refund yourself, so someone else must approve it.");
            if (!body.note) throw new AppError("VALIDATION_FAILED", "Some details need correcting.", [{ path: "note", message: "Write down why you are approving your own request." }]);
          }
          const saved = await tx.refund.update({ where: { id: refund.id }, data: { status: "APPROVED", decidedById: caller.staff.id, decisionNote: body.note } });
          await startRefund(tx, order, saved);
          await record(tx, caller, own ? "refund.self_approved" : "refund.approved", { type: "refund", id: refund.publicId }, { order: order.number, amountPaise: refund.amountPaise, note: body.note });
          return refundView(tx, refund.id);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/refunds/{id}/reject",
      summary: "Refuse a refund that is waiting for approval",
      access: { kind: "staff", permission: "refunds:approve" },
      params: idParams,
      body: z.object({ note: text(500) }),
      responses: { 200: { description: "Refused", schema: refundRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const { order, refund } = await lockRefund(tx, caller);
          if (refund.status !== "REQUESTED") throw new AppError("CONFLICT", STALE);
          await tx.refund.update({ where: { id: refund.id }, data: { status: "REJECTED", decidedById: caller.staff.id, decisionNote: body.note, destinationEncrypted: null } });
          await tx.payment.update({ where: { id: refund.paymentId }, data: { refundedPaise: { decrement: refund.amountPaise } } });
          await record(tx, caller, "refund.rejected", { type: "refund", id: refund.publicId }, { order: order.number, amountPaise: refund.amountPaise, note: body.note });
          return refundView(tx, refund.id);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/refunds/{id}/retry",
      summary: "Send a refund to the payment provider again",
      access: { kind: "staff", permission: "refunds:approve" },
      params: idParams,
      responses: { 200: { description: "It will be sent within a minute", schema: refundRow } },
      handler: (caller) =>
        busyTransaction(db, async (tx) => {
          const { order, refund } = await lockRefund(tx, caller);
          if (refund.status !== "APPROVED" || refund.method !== "ORIGINAL" || refund.nextAttemptAt) throw new AppError("CONFLICT", STALE);
          await tx.refund.update({ where: { id: refund.id }, data: { attempts: 0, nextAttemptAt: new Date(), lastError: null } });
          await record(tx, caller, "refund.retried", { type: "refund", id: refund.publicId }, { order: order.number });
          return refundView(tx, refund.id);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/refunds/{id}/destination",
      summary: "The buyer's UPI ID or bank account for a refund that staff pay. Every look is recorded.",
      access: { kind: "staff", permission: "refunds:approve" },
      params: idParams,
      responses: { 200: { description: "Removed once the refund is paid", schema: refundDestination } },
      handler: (caller) =>
        db.$transaction(async (tx) => {
          const refund = found(await tx.refund.findFirst({ where: { publicId: caller.params.id, status: "APPROVED", ...ofOrder(caller.staff) }, include: { order: true } }), "refund");
          if (!refund.destinationEncrypted) throw new AppError("NOT_FOUND", "The buyer has not sent these details yet.");
          await record(tx, caller, "refund.destination_viewed", { type: "refund", id: refund.publicId });
          return decryptDestination(keys, refund.order.publicId, refund.destinationEncrypted);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/refunds/{id}/paid",
      summary: "Record that staff have paid a refund",
      access: { kind: "staff", permission: "refunds:approve" },
      params: idParams,
      body: z.object({ reference }),
      responses: { 200: { description: "Completed. The buyer's bank details are removed.", schema: refundRow } },
      handler: ({ body, ...caller }) =>
        busyTransaction(db, async (tx) => {
          const { order, refund } = await lockRefund(tx, caller);
          if (refund.status !== "APPROVED" || refund.method !== "MANUAL") throw new AppError("CONFLICT", STALE);
          await tx.refund.update({ where: { id: refund.id }, data: { status: "COMPLETED", reference: body.reference, completedAt: new Date(), destinationEncrypted: null, decidedById: refund.decidedById ?? caller.staff.id } });
          if (refund.returnRequestId) await tx.returnRequest.update({ where: { id: refund.returnRequestId }, data: { destinationEncrypted: null } });
          await refundDone(tx, order, refund, true);
          await record(tx, caller, "refund.paid", { type: "refund", id: refund.publicId }, { order: order.number, amountPaise: refund.amountPaise, reference: body.reference });
          return refundView(tx, refund.id);
        }),
    }),
  ];
}
