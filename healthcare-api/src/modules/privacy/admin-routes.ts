import { randomUUID } from "node:crypto";
import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { writeAudit } from "../audit/audit.js";
import { removeTwoFactor } from "../identity/two-factor.js";
import { notify } from "../notifications/notify.js";
import { fileFormat, sendFile } from "../reports/files.js";
import { personalData } from "./copy.js";

const STATUSES = ["OPEN", "COMPLETED", "REJECTED"] as const;
const requestView = z
  .object({
    id: publicId,
    type: z.enum(["ACCESS", "CORRECTION", "DELETION"]),
    status: z.enum(STATUSES),
    details: z.string().nullable(),
    resolution: z.string().nullable(),
    customer: z.object({ name: z.string(), email: z.string() }),
    createdAt: dateTime,
    dueAt: dateTime,
  })
  .openapi("PrivacyRequestForStaff");

const include = { customer: { select: { id: true, publicId: true, name: true, email: true } } } satisfies Prisma.DataRequestInclude;
const toView = (row: Prisma.DataRequestGetPayload<{ include: typeof include }>) => ({
  ...row,
  id: row.publicId,
  createdAt: row.createdAt.toISOString(),
  dueAt: row.dueAt.toISOString(),
});

/**
 * Removes personal details and keeps an empty record, so order and tax records still point somewhere.
 * Orders and invoices keep the name and address on them, because tax law asks for complete records (A-027).
 * An adviser must confirm the retention rules before launch (R-003).
 * Returns the stored files to delete once this is saved.
 */
async function anonymise(tx: Transaction, customerId: bigint): Promise<string[]> {
  const owns = await tx.organisationMember.findFirst({
    where: { customerId, role: "OWNER", organisation: { status: { in: ["SUBMITTED", "INFO_REQUESTED", "APPROVED", "SUSPENDED"] } } },
  });
  if (owns) throw new AppError("CONFLICT", "This person owns a business account. Reject the application, or suspend and then close the business first.");
  const open = await tx.order.count({ where: { customerId, status: { in: ["PENDING", "CONFIRMED", "DISPATCHED"] } } });
  const owed = await tx.refund.count({ where: { order: { customerId }, status: { in: ["REQUESTED", "APPROVED"] } } });
  const returns = await tx.returnRequest.count({ where: { order: { customerId }, status: { in: ["REQUESTED", "APPROVED"] } } });
  const { email, phone } = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
  // Messages sent without logging in are found by email. What another account sent is never theirs.
  const mine = { OR: [{ customerId }, { customerId: null, email }] };
  const complaints = await tx.grievance.count({ where: { ...mine, status: { not: "RESOLVED" } } });
  if (open || owed || returns || complaints) throw new AppError("CONFLICT", "This person still has an open order, return, refund or complaint. Finish it first.");
  const where = { ownerId: customerId };
  await tx.customerSession.deleteMany({ where });
  await tx.verificationToken.deleteMany({ where });
  await removeTwoFactor(tx, "customer", customerId);
  await tx.customerAddress.deleteMany({ where: { customerId } });
  await tx.organisationMember.deleteMany({ where: { customerId, role: "BUYER" } });
  // Of a business that ordered, only what its orders and invoices show is kept. Of any other, nothing.
  const rejected = { status: "REJECTED", members: { some: { customerId, role: "OWNER" } } } satisfies Prisma.OrganisationWhereInput;
  const files = await tx.organisationDocument.findMany({ where: { organisation: rejected }, select: { storageKey: true } });
  await tx.organisation.deleteMany({ where: { ...rejected, orders: { none: {} }, quotes: { none: {} } } });
  await tx.organisationDocument.deleteMany({ where: { organisation: rejected } });
  await tx.organisation.updateMany({ where: rejected, data: { contactName: "Deleted", contactPhone: "" } });
  await tx.wishlistItem.deleteMany({ where: { customerId } });
  await tx.productReview.deleteMany({ where: { customerId } });
  await tx.lead.deleteMany({ where: mine });
  await tx.newsletterSubscriber.deleteMany({ where: { email } });
  await tx.cart.deleteMany({ where: { customerId } });
  await tx.notificationOutbox.deleteMany({ where: { recipient: { in: [email, ...(phone ? [phone] : [])] } } });
  await tx.grievance.deleteMany({ where: mine });
  await tx.customer.update({
    where: { id: customerId },
    data: {
      name: "Deleted customer",
      email: `deleted-${randomUUID()}@deleted.invalid`,
      phone: null,
      verifiedPhone: null,
      passwordHash: null,
      emailVerifiedAt: null,
      status: "ANONYMISED",
    },
  });
  return files.map(({ storageKey }) => storageKey);
}

export function privacyAdminRoutes(services: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/privacy-requests",
      summary: "List customer data requests, most urgent first",
      // Deleting personal data is limited to people who may delete customers.
      access: { kind: "staff", permission: "customers:delete" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize, status: z.enum(STATUSES).optional() }),
      responses: { 200: { description: "Requests", schema: listOf(requestView) } },
      async handler({ query }) {
        const { status, page, pageSize } = query;
        const where = status ? { status } : {};
        const [rows, total] = await Promise.all([
          services.db.dataRequest.findMany({ where, include, orderBy: [{ dueAt: "asc" }, { id: "asc" }], ...pageOf(query) }),
          services.db.dataRequest.count({ where }),
        ]);
        return { data: rows.map(toView), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/privacy-requests/{id}/copy",
      summary: "A file with everything the person gave us or that belongs to them, for an open request for a copy",
      access: { kind: "staff", permission: "customers:delete" },
      params: idParams,
      query: z.object({ format: fileFormat }),
      responses: { 200: { description: "The file" } },
      async handler({ staff, params, query, res, meta }) {
        const found = await services.db.dataRequest.findUnique({ where: { publicId: params.id }, include: { customer: true } });
        if (!found) throw new AppError("NOT_FOUND", "We could not find this request.");
        if (found.type !== "ACCESS") throw new AppError("CONFLICT", "This person did not ask for a copy of their data.");
        if (found.status !== "OPEN") throw new AppError("CONFLICT", "This request is already closed.");
        if (found.customer.status === "ANONYMISED") throw new AppError("CONFLICT", "This person's details were deleted, so there is nothing to copy.");
        return sendFile(services, {
          caller: { staff, meta, res },
          format: query.format,
          fileName: `healtheasy-data-copy-${found.publicId.slice(0, 8)}`,
          audit: { action: "privacy_request.copy_made", entity: { type: "privacy_request", id: found.publicId }, changes: { customer: found.customer.publicId } },
          sheets: () => personalData(services.db, found.customerId),
        });
      },
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/privacy-requests/{id}",
      summary: "Complete or reject a request. Completing a deletion removes the person's details.",
      access: { kind: "staff", permission: "customers:delete" },
      params: idParams,
      body: z.object({ status: z.enum(["COMPLETED", "REJECTED"]), resolution: text(1000) }),
      responses: { 200: { description: "Saved", schema: requestView } },
      async handler({ staff, params, body, meta }) {
        const { after, files } = await services.db.$transaction(async (tx) => {
          const found = await tx.dataRequest.findUnique({ where: { publicId: params.id }, include });
          if (!found) throw new AppError("NOT_FOUND", "We could not find this request.");
          const saved = await tx.dataRequest.updateMany({
            where: { id: found.id, status: "OPEN" },
            data: { ...body, handledById: staff.id, resolvedAt: new Date() },
          });
          if (saved.count !== 1) throw new AppError("CONFLICT", "This request is already closed.");
          let files: string[] = [];
          if (found.type === "DELETION" && body.status === "COMPLETED") {
            files = await anonymise(tx, found.customer.id);
            // The details may repeat what the person asked us to delete.
            await tx.dataRequest.updateMany({ where: { customerId: found.customer.id }, data: { details: null } });
          }
          await writeAudit(tx, meta, {
            actor: { type: "STAFF", id: staff.publicId },
            action: `privacy_request.${body.status.toLowerCase()}`,
            entity: { type: "customer", id: found.customer.publicId },
            changes: { type: found.type },
          });
          await notify(tx, { template: body.status === "COMPLETED" ? "privacy.completed" : "privacy.rejected", about: { privacyRequest: found.publicId }, to: { email: found.customer.email } });
          return { files, after: await tx.dataRequest.findUniqueOrThrow({ where: { id: found.id }, include }) };
        });
        for (const key of files) services.background(() => services.documents.delete(key));
        return toView(after);
      },
    }),
  ];
}
