import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { sha256 } from "../../lib/crypto.js";
import type { Services, Transaction } from "../../lib/services.js";
import type { Action } from "../access/catalogue.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";
import { convertApplicant } from "../leads/leads.js";
import { notify } from "../notifications/notify.js";
import type { TemplateKey } from "../notifications/templates.js";
import { createDocumentLinks, documentLinkQuery, documentLinkView } from "../documents/links.js";

const STATUSES = ["SUBMITTED", "INFO_REQUESTED", "APPROVED", "REJECTED", "SUSPENDED"] as const;
type Status = (typeof STATUSES)[number];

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
    /** Changes with everything an approver has to check. */
    version: z.string(),
    /** Empty means the default wholesale list. */
    priceListId: publicId.nullable(),
    documents: z.array(z.object({ id: publicId, kind: z.string(), fileName: z.string(), mimeType: z.string(), sizeBytes: z.number(), createdAt: dateTime })),
    members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string(), status: z.string() })),
    reviews: z.array(z.object({ status: z.enum(STATUSES), note: z.string().nullable(), by: z.string(), createdAt: dateTime })),
  })
  .openapi("Organisation");

const include = {
  assignedStaff: { select: { publicId: true, name: true } },
  priceList: { select: { publicId: true } },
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

const versionOf = ({ legalName, gstin, businessType, contactName, contactPhone, documents }: Row) =>
  sha256(JSON.stringify([legalName, gstin, businessType, contactName, contactPhone, documents.map(({ publicId: id }) => id)])).slice(0, 16);

const toDetail = (row: Row) => ({
  ...toSummary(row),
  contactName: row.contactName,
  contactPhone: row.contactPhone,
  version: versionOf(row),
  priceListId: row.priceList?.publicId ?? null,
  documents: row.documents.map((item) => ({ ...item, id: item.publicId, createdAt: item.createdAt.toISOString() })),
  members: row.members.map(({ customer, role, status }) => ({ ...customer, role, status })),
  reviews: row.reviews.map((item) => ({ ...item, by: item.staff.name, createdAt: item.createdAt.toISOString() })),
});

/** Which decisions are possible from each status, and which message the owner gets. */
type Decision = { path: string; permission: `organisations:${Action}`; summary: string; from: Status[]; to: Status; needsNote: boolean; template: TemplateKey };
const DECISIONS: Decision[] = [
  {
    path: "approve", permission: "organisations:approve", summary: "Approve a business", from: ["SUBMITTED", "INFO_REQUESTED", "SUSPENDED"], to: "APPROVED", needsNote: false, template: "business.approved",
  },
  {
    path: "reject", permission: "organisations:approve", summary: "Reject an application", from: ["SUBMITTED", "INFO_REQUESTED"], to: "REJECTED", needsNote: true, template: "business.rejected",
  },
  {
    path: "close", permission: "organisations:approve", summary: "Close a suspended business for good. Its orders and invoices stay.", from: ["SUSPENDED"], to: "REJECTED", needsNote: true, template: "business.closed",
  },
  {
    path: "suspend", permission: "organisations:approve", summary: "Suspend a business. Business prices stop at once.", from: ["APPROVED"], to: "SUSPENDED", needsNote: true, template: "business.suspended",
  },
  {
    path: "request-information", permission: "organisations:update", summary: "Ask the applicant for more information", from: ["SUBMITTED"], to: "INFO_REQUESTED", needsNote: true, template: "business.information",
  },
];

export function organisationAdminRoutes(services: Services): RouteDefinition[] {
  const find = async (tx: Transaction, staff: StaffPrincipal, id: string): Promise<Row> => {
    const row = await tx.organisation.findFirst({ where: { publicId: id, AND: [assignedScope(staff)] }, include });
    if (!row) throw new AppError("NOT_FOUND", "We could not find this business.");
    return row;
  };
  const documentParams = z.object({ id: publicId, documentId: publicId });
  const links = createDocumentLinks(services);

  const decide = ({ path, permission, summary, from, to, needsNote, template }: Decision) =>
    defineRoute({
      method: "post",
      path: `/v1/admin/organisations/{id}/${path}`,
      summary,
      access: { kind: "staff", permission },
      params: idParams,
      body: z.object({ note: needsNote ? text(1000) : text(1000).optional(), ...(to === "APPROVED" && { version: z.string().max(40) }) }),
      responses: { 200: { description: "Saved", schema: detailView } },
      async handler({ staff, params, body, meta }) {
        const row = await services.db
          .$transaction(async (tx) => {
            // The owner may be deleting a document at this moment.
            await tx.$queryRaw`SELECT id FROM organisations WHERE public_id = ${params.id} FOR UPDATE`;
            const before = await find(tx, staff, params.id);
            if (!from.includes(before.status)) throw new AppError("CONFLICT", "This cannot be done from the business's current status. Refresh the page.");
            if (to === "APPROVED" && body.version !== versionOf(before)) throw new AppError("CONFLICT", "The applicant has changed something since you opened this page. Refresh it and check again.");
            if (to === "APPROVED" && !before.documents.some(({ kind }) => kind === "GST_CERTIFICATE")) {
              throw new AppError("CONFLICT", "A GST certificate is needed before approval.");
            }
            // The status is checked again in the update, so two simultaneous decisions cannot both win.
            const saved = await tx.organisation.updateMany({
              where: { id: before.id, status: before.status },
              data: { status: to, ...(to === "APPROVED" && { approvedGstin: before.gstin }), ...(to === "REJECTED" && { approvedGstin: null }) },
            });
            if (saved.count !== 1) throw new AppError("CONFLICT", "Someone else has just changed this business. Refresh the page.");
            if (to === "APPROVED") await convertApplicant(tx, before.id, staff.id);
            const review = await tx.organisationReview.create({ data: { organisationId: before.id, staffId: staff.id, status: to, note: body.note ?? null } });
            await writeAudit(tx, meta, {
              actor: { type: "STAFF", id: staff.publicId },
              action: `organisation.${to.toLowerCase()}`,
              entity: { type: "organisation", id: before.publicId },
              changes: { status: { from: before.status, to }, note: body.note },
            });
            const owner = before.members.find(({ role }) => role === "OWNER")?.customer.email;
            await notify(tx, { template, about: { business: before.publicId }, to: { email: owner }, key: String(review.id) });
            return find(tx, staff, params.id);
          })
          .catch((error: unknown) => {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
              throw new AppError("CONFLICT", "Another approved business already uses this GSTIN.");
            }
            throw error;
          });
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
      responses: { 200: { description: "The link. Opening it is recorded.", schema: documentLinkView } },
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
          return links.create(staff, params.documentId, `/v1/admin/organisations/${params.id}/documents/${params.documentId}/content`);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/organisations/{id}/documents/{documentId}/content",
      summary: "Download a document through its link",
      access: { kind: "staff", permission: "organisations:read" },
      params: documentParams,
      query: documentLinkQuery,
      responses: { 200: { description: "The file" } },
      async handler({ staff, params, query, res }) {
        const row = await find(services.db, staff, params.id);
        const document = row.documents.find(({ publicId: id }) => id === params.documentId);
        if (!document) throw new AppError("NOT_FOUND", "We could not find this document.");
        return links.open(staff, document, query, res);
      },
    }),
  ];
}
