import { dateTime, orNull, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Prisma } from "../../generated/prisma/client.js";

const person = orNull(z.object({ id: publicId, name: z.string() }));
const orderLink = z.object({ id: publicId, number: z.string() });
const personOf = (row: { publicId: string; name: string } | null) => row && { id: row.publicId, name: row.name };

export const refundRow = z
  .object({
    id: publicId,
    order: orderLink,
    amountPaise: z.number(),
    status: z.enum(["REQUESTED", "APPROVED", "COMPLETED", "REJECTED"]),
    /** MANUAL refunds are paid by staff to the buyer's UPI ID or bank account. */
    method: z.enum(["ORIGINAL", "MANUAL"]),
    reason: z.string(),
    requestedBy: person,
    decidedBy: person,
    decisionNote: z.string().nullable(),
    reference: z.string().nullable(),
    lastError: z.string().nullable(),
    /** The provider refused it several times, so somebody must start it again. */
    stuck: z.boolean(),
    hasDestination: z.boolean(),
    createdAt: dateTime,
    completedAt: dateTime.nullable(),
  })
  .openapi("Refund");
export const refundRowInclude = { order: { select: { publicId: true, number: true } }, requestedBy: true, decidedBy: true } satisfies Prisma.RefundInclude;
export const showRefund = (row: Prisma.RefundGetPayload<{ include: typeof refundRowInclude }>) => ({
  ...row,
  id: row.publicId,
  order: { id: row.order.publicId, number: row.order.number },
  requestedBy: personOf(row.requestedBy),
  decidedBy: personOf(row.decidedBy),
  stuck: row.status === "APPROVED" && row.method === "ORIGINAL" && row.nextAttemptAt === null,
  hasDestination: row.destinationEncrypted !== null,
  createdAt: row.createdAt.toISOString(),
  completedAt: row.completedAt?.toISOString() ?? null,
});

export const transferRow = z
  .object({
    id: publicId,
    order: orderLink.extend({ totalPaise: z.number(), businessName: z.string().nullable() }),
    amountPaise: z.number(),
    reference: z.string(),
    status: z.enum(["SUBMITTED", "CONFIRMED", "REJECTED"]),
    note: z.string().nullable(),
    decidedBy: person,
    decidedAt: dateTime.nullable(),
    createdAt: dateTime,
  })
  .openapi("BankTransfer");
export const transferInclude = { order: { select: { publicId: true, number: true, totalPaise: true, businessName: true } }, decidedBy: true } satisfies Prisma.BankTransferInclude;
export const showTransfer = (row: Prisma.BankTransferGetPayload<{ include: typeof transferInclude }>) => ({
  ...row,
  id: row.publicId,
  order: { ...row.order, id: row.order.publicId },
  decidedBy: personOf(row.decidedBy),
  decidedAt: row.decidedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});
