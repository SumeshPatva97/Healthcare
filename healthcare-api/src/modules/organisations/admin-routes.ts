import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, Reply, type RouteDefinition } from "../../http/routes.js";
import { Prisma } from "../../generated/prisma/client.js";
import { safeEqual } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import type { Action } from "../access/catalogue.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";

const STATUSES = ["SUBMITTED", "INFO_REQUESTED", "APPROVED", "REJECTED", "SUSPENDED"] as const;
type Status = (typeof STATUSES)[number];
const LINK_LIFETIME_MS = 60_000;

const summaryView = z
  .object({
    id: publicId,
    legalName: z.string(),
    gstin: z.string(),
    businessType: z.string(),
    status: z.enum(STATUSES),
    assignee: z.object({ id: publicId, name: z.string() }).nullable(),
    submittedAt: dateTime,
  })
  .openapi("OrganisationSummary");
const detailView = summaryView
  .extend({
    contactName: z.string(),
    contactPhone: z.string(),
    documents: z.array(z.object({ id: publicId, kind: z.string(), fileName: z.string(), mimeType: z.string(), sizeBytes: z.number(), createdAt: dateTime })),
    members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string(), status: z.string() })),
    reviews: z.array(z.object({ status: z.enum(STATUSES), note: z.string().nullable(), by: z.string(), createdAt: dateTime })),
  })
  .openapi("Organisation");

const include = {
  assignedStaff: { select: { publicId: true, name: true } },
  documents: { orderBy: { id: "asc" } },
  members: { include: { customer: { select: { name: true, email: true } } }, orderBy: { id: "asc" } },
  reviews: { include: { staff: { select: { name: true } } }, orderBy: { id: "desc" } },
} satisfies Prisma.OrganisationInclude;
type Row = Prisma.OrganisationGetPayload<{ include: typeof include }>;

const toSummary = (row: Pick<Row, "publicId" | "legalName" | "gstin" | "businessType" | "status" | "assignedStaff" | "submittedAt">) => ({
  id: row.publicId,
  legalName: row.legalName,
  gstin: row.gstin,
  businessType: row.businessType,
  status: row.status,
  assignee: row.assignedStaff && { id: row.assignedStaff.publicId, name: row.assignedStaff.name },
  submittedAt: row.submittedAt.toISOString(),
});

const toDetail = (row: Row) => ({
  ...toSummary(row),
  contactName: row.contactName,
  contactPhone: row.contactPhone,
  documents: row.documents.map((item) => ({ ...item, id: item.publicId, createdAt: item.createdAt.toISOString() })),
  members: row.members.map(({ customer, role, status }) => ({ ...customer, role, status })),
  reviews: row.reviews.map((item) => ({ ...item, by: item.staff.name, createdAt: item.createdAt.toISOString() })),
});

/** Which decisions are possible from each status, and what the applicant is told. */
type Decision = { path: string; permission: `organisations:${Action}`; summary: string; from: Status[]; to: Status; needsNote: boolean; subject: string; message: string };
const DECISIONS: Decision[] = [
  {
    path: "approve", permission: "organisations:approve", summary: "Approve a business", from: ["SUBMITTED", "INFO_REQUESTED", "SUSPENDED"], to: "APPROVED", needsNote: false,
    subject: "Your business account is approved", message: "Your business account is approved. Log in to see business prices.",
  },
  {
    path: "reject", permission: "organisations:approve", summary: "Reject an application", from: ["SUBMITTED", "INFO_REQUESTED"], to: "REJECTED", needsNote: true,
    subject: "About your business application", message: "We could not approve your business application.",
  },
  {
    path: "suspend", permission: "organisations:approve", summary: "Suspend a business. Business prices stop at once.", from: ["APPROVED"], to: "SUSPENDED", needsNote: true,
    subject: "Your business account is suspended", message: "Your business account is suspended, and business prices are not available for now.",
  },
  {
    path: "request-information", permission: "organisations:update", summary: "Ask the applicant for more information", from: ["SUBMITTED"], to: "INFO_REQUESTED", needsNote: true,
    subject: "We need more information about your business", message: "We need a little more information before we can approve your business account.",
  },
];

export function organisationAdminRoutes(services: Services): RouteDefinition[] {
  const find = async (tx: Transaction, staff: StaffPrincipal, id: string): Promise<Row> => {
    const row = await tx.organisation.findFirst({ where: { publicId: id, AND: [assignedScope(staff)] }, include });
    if (!row) throw new AppError("NOT_FOUND", "We could not find this business.");
    return row;
  };
  const documentParams = z.object({ id: publicId, documentId: publicId });
  const signature = (staff: StaffPrincipal, documentId: string, expires: number) =>
    services.keys.sign("document-link", `${staff.publicId}:${documentId}:${expires}`);

  const decide = ({ path, permission, summary, from, to, needsNote, subject, message }: Decision) =>
    defineRoute({
      method: "post",
      path: `/v1/admin/organisations/{id}/${path}`,
      summary,
      access: { kind: "staff", permission },
      params: idParams,
      body: z.object({ note: needsNote ? text(1000) : text(1000).optional() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      async handler({ staff, params, body, meta }) {
        const row = await services.db
          .$transaction(async (tx) => {
            const before = await find(tx, staff, params.id);
            if (!from.includes(before.status)) throw new AppError("CONFLICT", "This cannot be done from the business's current status. Refresh the page.");
            if (to === "APPROVED" && !before.documents.some(({ kind }) => kind === "GST_CERTIFICATE")) {
              throw new AppError("CONFLICT", "A GST certificate is needed before approval.");
            }
            // The status is checked again in the update, so two simultaneous decisions cannot both win.
            const saved = await tx.organisation.updateMany({
              where: { id: before.id, status: before.status },
              data: { status: to, ...(to === "APPROVED" && { approvedGstin: before.gstin }) },
            });
            if (saved.count !== 1) throw new AppError("CONFLICT", "Someone else has just changed this business. Refresh the page.");
            await tx.organisationReview.create({ data: { organisationId: before.id, staffId: staff.id, status: to, note: body.note ?? null } });
            await writeAudit(tx, meta, {
              actor: { type: "STAFF", id: staff.publicId },
              action: `organisation.${to.toLowerCase()}`,
              entity: { type: "organisation", id: before.publicId },
              changes: { status: { from: before.status, to }, note: body.note },
            });
            return find(tx, staff, params.id);
          })
          .catch((error: unknown) => {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
              throw new AppError("CONFLICT", "Another approved business already uses this GSTIN.");
            }
            throw error;
          });
        const owner = row.members.find(({ role }) => role === "OWNER")?.customer.email;
        if (owner) {
          const note = body.note ? `\n\nMessage from our team:\n${body.note}` : "";
          services.background(() =>
            services.messenger.email({ to: owner, subject, text: `${message}${note}\n\n${services.config.storefrontOrigin}/account/business` }),
          );
        }
        return toDetail(row);
      },
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/organisations",
      summary: "List businesses",
      access: { kind: "staff", permission: "organisations:read" },
      query: z.object({ ...pageQuery, status: z.enum(STATUSES).optional() }),
      responses: { 200: { description: "Businesses the caller may see", schema: listOf(summaryView) } },
      async handler({ staff, query }) {
        const { q, status, page, pageSize } = query;
        const where: Prisma.OrganisationWhereInput = {
          AND: [assignedScope(staff), status ? { status } : {}, q ? { OR: [{ legalName: { contains: q } }, { gstin: { startsWith: q } }] } : {}],
        };
        const [rows, total] = await Promise.all([
          services.db.organisation.findMany({ where, include: { assignedStaff: include.assignedStaff }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          services.db.organisation.count({ where }),
        ]);
        return { data: rows.map(toSummary), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/organisations/{id}",
      summary: "One business with its documents, people and history",
      access: { kind: "staff", permission: "organisations:read" },
      params: idParams,
      responses: { 200: { description: "The business", schema: detailView } },
      handler: async ({ staff, params }) => toDetail(await find(services.db, staff, params.id)),
    }),
    ...DECISIONS.map(decide),
    defineRoute({
      method: "post",
      path: "/v1/admin/organisations/{id}/assign",
      summary: "Assign a business to an employee, or to nobody",
      access: { kind: "staff", permission: "organisations:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params, body, meta }) =>
        services.db.$transaction(async (tx) => {
          const before = await find(tx, staff, params.id);
          const assignee = body.employeeId ? await findAssignee(tx, staff, body.employeeId, "organisations") : null;
          await tx.organisation.update({ where: { id: before.id }, data: { assignedStaffId: assignee?.id ?? null } });
          await writeAudit(tx, meta, {
            actor: { type: "STAFF", id: staff.publicId },
            action: "organisation.assigned",
            entity: { type: "organisation", id: before.publicId },
            changes: { assignee: { from: before.assignedStaff?.publicId ?? null, to: assignee?.publicId ?? null } },
          });
          return toDetail(await find(tx, staff, params.id));
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/organisations/{id}/documents/{documentId}/link",
      summary: "Create a one-minute link to a document, for the caller only",
      access: { kind: "staff", permission: "organisations:read" },
      params: documentParams,
      responses: { 200: { description: "The link. Opening it is recorded.", schema: z.object({ path: z.string(), expiresAt: dateTime }).openapi("DocumentLink") } },
      handler: ({ staff, params, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await find(tx, staff, params.id);
          if (!row.documents.some(({ publicId: id }) => id === params.documentId)) throw new AppError("NOT_FOUND", "We could not find this document.");
          await writeAudit(tx, meta, {
            actor: { type: "STAFF", id: staff.publicId },
            action: "organisation.document_opened",
            entity: { type: "organisation", id: row.publicId },
            changes: { document: params.documentId },
          });
          const expires = Date.now() + LINK_LIFETIME_MS;
          const query = new URLSearchParams({ expires: String(expires), signature: signature(staff, params.documentId, expires) });
          return { path: `/v1/admin/organisations/${params.id}/documents/${params.documentId}/content?${query}`, expiresAt: new Date(expires).toISOString() };
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/organisations/{id}/documents/{documentId}/content",
      summary: "Download a document through its link",
      access: { kind: "staff", permission: "organisations:read" },
      params: documentParams,
      query: z.object({ expires: z.coerce.number().int(), signature: z.string().length(64) }),
      responses: { 200: { description: "The file" } },
      async handler({ staff, params, query, res }) {
        const row = await find(services.db, staff, params.id);
        const document = row.documents.find(({ publicId: id }) => id === params.documentId);
        if (!document) throw new AppError("NOT_FOUND", "We could not find this document.");
        if (query.expires < Date.now() || !safeEqual(query.signature, signature(staff, params.documentId, query.expires))) {
          throw new AppError("FORBIDDEN", "This link has expired. Open the document again.");
        }
        const file = await services.documents.get(document.storageKey);
        res.setHeader("Content-Type", document.mimeType);
        // Always a download, so an uploaded file never runs as a page on our address.
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`);
        return new Reply(200, file);
      },
    }),
  ];
}
