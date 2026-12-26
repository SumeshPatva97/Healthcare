import { dateTime, idParams, listOf, orNull, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { notify } from "../notifications/notify.js";
import { grievanceFields, grievanceStatus, lockGrievance, toFields } from "./grievances.js";

const staffFields = {
  ...grievanceFields,
  name: z.string(),
  assignee: orNull(z.object({ id: publicId, name: z.string() })),
  /** The deadline that has passed, if any. */
  overdue: z.enum(["ANSWER", "SETTLE"]).nullable(),
};
const rowView = z.object(staffFields).openapi("ComplaintRow");
const detailView = z
  .object({
    ...staffFields,
    email: z.string(),
    phone: z.string().nullable(),
    registered: z.boolean(),
    order: orNull(z.object({ id: publicId, number: z.string() })),
    messages: z.array(z.object({ staff: z.string().nullable(), internal: z.boolean(), body: z.string(), createdAt: dateTime })),
  })
  .openapi("ComplaintForStaff");

const include = { assignedStaff: true, order: true, messages: { include: { staff: true }, orderBy: { id: "asc" } } } satisfies Prisma.GrievanceInclude;

function toRow({ assignedStaff, ...row }: Prisma.GrievanceGetPayload<{ include: { assignedStaff: true } }>) {
  const now = new Date();
  const settled = row.status === "RESOLVED";
  return {
    ...toFields(row),
    name: row.name,
    assignee: assignedStaff && { id: assignedStaff.publicId, name: assignedStaff.name },
    overdue: settled ? null : row.resolveBy < now ? ("SETTLE" as const) : !row.acknowledgedAt && row.acknowledgeBy < now ? ("ANSWER" as const) : null,
  };
}
const toDetail = (row: Prisma.GrievanceGetPayload<{ include: typeof include }>) => ({
  ...toRow(row),
  email: row.email,
  phone: row.phone,
  registered: row.customerId !== null,
  order: row.order && { id: row.order.publicId, number: row.order.number },
  messages: row.messages.map(({ staff, internal, body, createdAt }) => ({ staff: staff?.name ?? null, internal, body, createdAt: createdAt.toISOString() })),
});

export function grievanceAdminRoutes({ db }: Services): RouteDefinition[] {
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  type Locked = Awaited<ReturnType<typeof lockGrievance>>;
  type Change = { action: string; data: Prisma.GrievanceUncheckedUpdateInput; changes?: Record<string, unknown> };

  /** Changes a complaint this employee may see, and records it. What was written stays out of the audit log. */
  const change = ({ staff, meta, params }: Caller, plan: (tx: Transaction, row: Locked) => Promise<Change>) =>
    busyTransaction(db, async (tx) => {
      const row = await lockGrievance(tx, { publicId: params.id, ...assignedScope(staff) });
      const { action, data, changes } = await plan(tx, row);
      const saved = await tx.grievance.update({ where: { id: row.id }, data, include });
      await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "grievance", id: row.publicId }, ...(changes && { changes }) });
      return toDetail(saved);
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/grievances",
      summary: "Complaints, most urgent first: those waiting for an answer, then by deadline, settled ones last",
      access: { kind: "staff", permission: "complaints:read" },
      query: z.object({ ...pageQuery, status: grievanceStatus.optional(), overdue: z.literal("true").optional(), assigned: z.enum(["me", "none"]).optional() }),
      responses: { 200: { description: "Only complaints this employee may see", schema: listOf(rowView) } },
      async handler({ staff, query }) {
        const { q, status, overdue, assigned, page, pageSize } = query;
        const now = new Date();
        const where: Prisma.GrievanceWhereInput = {
          AND: [
            assignedScope(staff),
            status ? { status } : {},
            overdue ? { status: { not: "RESOLVED" }, OR: [{ resolveBy: { lt: now } }, { acknowledgedAt: null, acknowledgeBy: { lt: now } }] } : {},
            assigned ? { assignedStaffId: assigned === "me" ? staff.id : null } : {},
            q ? { OR: [{ number: { contains: q } }, { name: { contains: q } }, { email: { contains: q } }, { subject: { contains: q } }, { order: { number: { contains: q } } }] } : {},
          ],
        };
        // The database sorts a status by its place in the list, so OPEN comes first and RESOLVED last.
        const [rows, total] = await Promise.all([
          db.grievance.findMany({ where, include: { assignedStaff: true }, orderBy: [{ status: "asc" }, { resolveBy: "asc" }, { id: "asc" }], ...pageOf(query) }),
          db.grievance.count({ where }),
        ]);
        return { data: rows.map(toRow), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/grievances/{id}",
      summary: "One complaint with the whole conversation",
      access: { kind: "staff", permission: "complaints:read" },
      params: idParams,
      responses: { 200: { description: "The complaint", schema: detailView } },
      handler: async ({ staff, params }) => toDetail(found(await db.grievance.findFirst({ where: { publicId: params.id, ...assignedScope(staff) }, include }), "complaint")),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/grievances/{id}/messages",
      summary: "Answer a complaint, or add a note that only staff can see",
      access: { kind: "staff", permission: "complaints:update" },
      params: idParams,
      body: z.object({ body: text(3000), internal: z.boolean() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { body, internal }, ...caller }) =>
        change(caller, async (tx, row) => {
          const message = await tx.grievanceMessage.create({ data: { grievanceId: row.id, staffId: caller.staff.id, internal, body } });
          if (internal) return { action: "grievance.note_added", data: {} };
          await notify(tx, { template: "grievance.reply", about: { grievance: row.publicId }, to: { email: row.email }, key: String(message.id) });
          return {
            action: "grievance.answered",
            data: { acknowledgedAt: row.acknowledgedAt ?? new Date(), ...(row.status === "OPEN" && { status: "ACKNOWLEDGED" }) },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/grievances/{id}/resolve",
      summary: "Settle a complaint with a final answer",
      access: { kind: "staff", permission: "complaints:update" },
      params: idParams,
      body: z.object({ body: text(3000) }),
      responses: { 200: { description: "Settled", schema: detailView } },
      handler: ({ body: { body }, ...caller }) =>
        change(caller, async (tx, row) => {
          if (row.status === "RESOLVED") throw new AppError("CONFLICT", STALE);
          const message = await tx.grievanceMessage.create({ data: { grievanceId: row.id, staffId: caller.staff.id, body } });
          await notify(tx, { template: "grievance.resolved", about: { grievance: row.publicId }, to: { email: row.email }, key: String(message.id) });
          const now = new Date();
          return { action: "grievance.resolved", data: { status: "RESOLVED", resolvedAt: now, acknowledgedAt: row.acknowledgedAt ?? now } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/grievances/{id}/assign",
      summary: "Give a complaint to an employee, or to nobody",
      access: { kind: "staff", permission: "complaints:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, row) => {
          const assignee = body.employeeId ? await findAssignee(tx, caller.staff, body.employeeId, "complaints") : null;
          return {
            action: "grievance.assigned",
            data: { assignedStaffId: assignee?.id ?? null },
            changes: { assignee: { from: row.assignedStaff?.publicId ?? null, to: assignee?.publicId ?? null } },
          };
        }),
    }),
  ];
}
