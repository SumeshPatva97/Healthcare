import { dateTime, idParams, listOf, orNull, pageOf, pageQuery, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { Services, Transaction } from "../../lib/services.js";
import { found, staffActor } from "../access/actor.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";

const enquiryView = z
  .object({
    id: publicId,
    kind: z.enum(["CONTACT", "PRODUCT", "FEEDBACK"]),
    name: z.string(),
    email: z.string(),
    phone: z.string().nullable(),
    message: z.string(),
    product: orNull(z.object({ id: publicId, name: z.string() })),
    assignee: orNull(z.object({ id: publicId, name: z.string() })),
    answeredAt: dateTime.nullable(),
    createdAt: dateTime,
  })
  .openapi("Enquiry");

const include = { product: true, assignedStaff: true } satisfies Prisma.EnquiryInclude;
const toView = ({ product, assignedStaff, ...row }: Prisma.EnquiryGetPayload<{ include: typeof include }>) => ({
  ...row,
  id: row.publicId,
  product: product && { id: product.publicId, name: product.name },
  assignee: assignedStaff && { id: assignedStaff.publicId, name: assignedStaff.name },
  answeredAt: row.answeredAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

/** The inbox for messages from the store. Phase 6 turns them into leads with notes and reminders. */
export function enquiryAdminRoutes({ db }: Services): RouteDefinition[] {
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  type Change = { action: string; data: Prisma.EnquiryUncheckedUpdateInput; changes: Record<string, unknown> };

  /** Changes a message this employee may see, and records it. */
  const change = ({ staff, meta, params }: Caller, plan: (tx: Transaction, row: Prisma.EnquiryGetPayload<{ include: typeof include }>) => Promise<Change>) =>
    db.$transaction(async (tx) => {
      const row = found(await tx.enquiry.findFirst({ where: { publicId: params.id, ...assignedScope(staff) }, include }), "message");
      const { action, data, changes } = await plan(tx, row);
      const saved = await tx.enquiry.update({ where: { id: row.id }, data, include });
      await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "enquiry", id: row.publicId }, changes });
      return toView(saved);
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/enquiries",
      summary: "Messages sent through forms in the store, newest first",
      access: { kind: "staff", permission: "leads:read" },
      query: z.object({ ...pageQuery, status: z.enum(["OPEN", "ANSWERED"]).optional() }),
      responses: { 200: { description: "Only messages this employee may see", schema: listOf(enquiryView) } },
      async handler({ staff, query }) {
        const { q, status, page, pageSize } = query;
        const where: Prisma.EnquiryWhereInput = {
          AND: [
            assignedScope(staff),
            status ? { answeredAt: status === "OPEN" ? null : { not: null } } : {},
            q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }, { product: { name: { contains: q } } }] } : {},
          ],
        };
        const [rows, total] = await Promise.all([db.enquiry.findMany({ where, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }), db.enquiry.count({ where })]);
        return { data: rows.map(toView), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/enquiries/{id}",
      summary: "Mark a message as answered, or open it again",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ answered: z.boolean() }),
      responses: { 200: { description: "Saved", schema: enquiryView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (_tx, row) => ({
          action: body.answered ? "enquiry.answered" : "enquiry.reopened",
          data: { answeredAt: body.answered ? (row.answeredAt ?? new Date()) : null },
          changes: {},
        })),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/enquiries/{id}/assign",
      summary: "Give a message to an employee, or to nobody",
      access: { kind: "staff", permission: "leads:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: enquiryView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, row) => {
          const assignee = body.employeeId ? await findAssignee(tx, caller.staff, body.employeeId, "leads") : null;
          return {
            action: "enquiry.assigned",
            data: { assignedStaffId: assignee?.id ?? null },
            changes: { assignee: { from: row.assignedStaff?.publicId ?? null, to: assignee?.publicId ?? null } },
          };
        }),
    }),
  ];
}
