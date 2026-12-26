import { dateTime, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { Transaction } from "../../lib/services.js";
import { found } from "../access/actor.js";

export const grievanceCategory = z.enum(["ORDER", "PRODUCT", "PAYMENT", "DELIVERY", "PRIVACY", "OTHER"]);
export const grievanceStatus = z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]);

/** What the person who complained and staff both see. */
export const grievanceFields = {
  id: publicId,
  number: z.string(),
  category: grievanceCategory,
  /** OPEN waits for an answer, ACKNOWLEDGED has one. */
  status: grievanceStatus,
  subject: z.string(),
  createdAt: dateTime,
  acknowledgeBy: dateTime,
  resolveBy: dateTime,
  acknowledgedAt: dateTime.nullable(),
  resolvedAt: dateTime.nullable(),
};

type Row = Prisma.GrievanceGetPayload<object>;
export const toFields = (row: Row) => ({
  id: row.publicId,
  number: row.number,
  category: row.category,
  status: row.status,
  subject: row.subject,
  createdAt: row.createdAt.toISOString(),
  acknowledgeBy: row.acknowledgeBy.toISOString(),
  resolveBy: row.resolveBy.toISOString(),
  acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
});

/** The same day of the next month, or its last day. The law gives one month to settle a complaint. */
export function nextMonth(from: Date): Date {
  const date = new Date(from);
  date.setUTCMonth(date.getUTCMonth() + 1);
  if (date.getUTCDate() !== from.getUTCDate()) date.setUTCDate(0);
  return date;
}

/** Locks a complaint and reads it, so an answer and a reply at the same moment do not undo each other. */
export async function lockGrievance(tx: Transaction, where: Prisma.GrievanceWhereInput & { publicId: string }) {
  await tx.$queryRaw`SELECT id FROM grievances WHERE public_id = ${where.publicId} FOR UPDATE`;
  return found(await tx.grievance.findFirst({ where, include: { assignedStaff: true } }), "complaint");
}
