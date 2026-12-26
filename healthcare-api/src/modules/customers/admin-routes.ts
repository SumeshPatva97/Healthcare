import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { LeadSource, LeadStatus, MemberRole, OrganisationStatus, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { assignedScope, can, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { grievanceStatus } from "../grievances/grievances.js";
import { revokeAllSessions } from "../identity/sessions.js";
import { orderStatus } from "../orders/views.js";

const status = z.enum(["ACTIVE", "DISABLED"]);
const rowView = z
  .object({
    id: publicId,
    name: z.string(),
    email: z.string(),
    phone: z.string().nullable(),
    status,
    /** The approved business this person buys for. */
    business: z.string().nullable(),
    /** Only orders this employee may see. Empty when they may not see orders at all. */
    orderCount: z.number().nullable(),
    createdAt: dateTime,
  })
  .openapi("CustomerRow");
const detailView = rowView
  .extend({
    emailVerified: z.boolean(),
    phoneVerified: z.boolean(),
    lastLoginAt: dateTime.nullable(),
    // The newest records this employee may see. Empty (null) when they may not open that part of the panel.
    businesses: z.array(z.object({ id: publicId, name: z.string(), role: z.enum(MemberRole), status: z.enum(OrganisationStatus) })).nullable(),
    orders: z.array(z.object({ id: publicId, number: z.string(), status: orderStatus, totalPaise: z.number(), createdAt: dateTime })).nullable(),
    leads: z.array(z.object({ id: publicId, source: z.enum(LeadSource), status: z.enum(LeadStatus), createdAt: dateTime })).nullable(),
    complaints: z.array(z.object({ id: publicId, number: z.string(), subject: z.string(), status: grievanceStatus, createdAt: dateTime })).nullable(),
    /** Paid minus refunded, for the orders this employee may see. */
    spentPaise: z.number().nullable(),
  })
  .openapi("CustomerForStaff");

const buysFor = { status: "ACTIVE", organisation: { status: "APPROVED" } } satisfies Prisma.OrganisationMemberWhereInput;
const include = { memberships: { where: buysFor, include: { organisation: true } } } satisfies Prisma.CustomerInclude;
type Row = Prisma.CustomerGetPayload<{ include: typeof include }>;

const toRow = (row: Row, orderCount: number | null) => ({
  id: row.publicId,
  name: row.name,
  email: row.email,
  phone: row.phone,
  // Deleted people never get here, see `visibleTo`.
  status: row.status as z.infer<typeof status>,
  business: row.memberships[0]?.organisation.legalName ?? null,
  orderCount,
  createdAt: row.createdAt.toISOString(),
});

/** People this employee may see: everyone, or those with an order, lead or complaint the employee can open. */
export function visibleTo(staff: StaffPrincipal): Prisma.CustomerWhereInput {
  const some = assignedScope(staff);
  return {
    status: { not: "ANONYMISED" },
    ...(staff.scope !== "ALL" && {
      OR: [
        ...(can(staff, "orders:read") ? [{ orders: { some } }] : []),
        ...(can(staff, "leads:read") ? [{ leads: { some } }] : []),
        ...(can(staff, "complaints:read") ? [{ grievances: { some } }] : []),
      ],
    }),
  };
}

async function showCustomer(db: Transaction, staff: StaffPrincipal, id: string) {
  const row = found(await db.customer.findFirst({ where: { publicId: id, ...visibleTo(staff) }, include }), "customer");
  const where = { customerId: row.id, ...assignedScope(staff) };
  const newest = { orderBy: { id: "desc" }, take: 20 } as const;
  const orders = can(staff, "orders:read") ? await db.order.findMany({ where, ...newest }) : null;
  const orderCount = orders && (await db.order.count({ where }));
  const paid = orders && (await db.payment.aggregate({ where: { status: "PAID", order: where }, _sum: { amountPaise: true, refundedPaise: true } }))._sum;
  const leads = can(staff, "leads:read") ? await db.lead.findMany({ where, ...newest }) : null;
  const complaints = can(staff, "complaints:read") ? await db.grievance.findMany({ where, ...newest }) : null;
  const businesses = can(staff, "organisations:read")
    ? await db.organisationMember.findMany({ where: { customerId: row.id, status: "ACTIVE", organisation: assignedScope(staff) }, include: { organisation: true }, ...newest })
    : null;
  return {
    ...toRow(row, orderCount),
    emailVerified: row.emailVerifiedAt !== null,
    phoneVerified: row.verifiedPhone !== null,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    businesses: businesses && businesses.map(({ role, organisation }) => ({ id: organisation.publicId, name: organisation.legalName, role, status: organisation.status })),
    orders: orders && orders.map(({ publicId: id, number, status, totalPaise, createdAt }) => ({ id, number, status, totalPaise, createdAt: createdAt.toISOString() })),
    leads: leads && leads.map(({ publicId: id, source, status, createdAt }) => ({ id, source, status, createdAt: createdAt.toISOString() })),
    complaints: complaints && complaints.map(({ publicId: id, number, subject, status, createdAt }) => ({ id, number, subject, status, createdAt: createdAt.toISOString() })),
    spentPaise: paid && (paid.amountPaise ?? 0) - (paid.refundedPaise ?? 0),
  };
}

export function customerAdminRoutes({ db }: Services): RouteDefinition[] {
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };

  const setStatus = ({ staff, meta, params }: Caller, to: z.infer<typeof status>, reason?: string) =>
    busyTransaction(db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM customers WHERE public_id = ${params.id} FOR UPDATE`;
      const row = found(await tx.customer.findFirst({ where: { publicId: params.id, ...visibleTo(staff) } }), "customer");
      if (row.status === to) throw new AppError("CONFLICT", STALE);
      await tx.customer.update({ where: { id: row.id }, data: { status: to } });
      // Also when unblocking: a login or link that was under way during the block must not start to work now.
      await revokeAllSessions(tx, "customer", row.id);
      await tx.verificationToken.updateMany({ where: { ownerId: row.id, usedAt: null }, data: { usedAt: new Date() } });
      await writeAudit(tx, meta, {
        actor: staffActor(staff),
        action: to === "DISABLED" ? "customer.blocked" : "customer.unblocked",
        entity: { type: "customer", id: row.publicId },
        ...(reason && { changes: { reason } }),
      });
      return showCustomer(tx, staff, params.id);
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/customers",
      summary: "Customers with an account, newest first",
      access: { kind: "staff", permission: "customers:read" },
      query: z.object({ ...pageQuery, status: status.optional(), kind: z.enum(["business", "retail"]).optional() }),
      responses: { 200: { description: "Only customers this employee may see", schema: listOf(rowView) } },
      async handler({ staff, query }) {
        const { q, status, kind, page, pageSize } = query;
        const where: Prisma.CustomerWhereInput = {
          AND: [
            visibleTo(staff),
            status ? { status } : {},
            kind ? { memberships: { [kind === "business" ? "some" : "none"]: buysFor } } : {},
            // Phone numbers are stored without spaces.
            q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }, { phone: { contains: q.replaceAll(/[\s()-]/g, "") || q } }] } : {},
          ],
        };
        const [rows, total] = await Promise.all([db.customer.findMany({ where, include, orderBy: { id: "desc" }, ...pageOf(query) }), db.customer.count({ where })]);
        const counts = can(staff, "orders:read")
          ? await db.order.groupBy({ by: ["customerId"], where: { customerId: { in: rows.map(({ id }) => id) }, ...assignedScope(staff) }, _count: true })
          : null;
        const orderCount = (id: bigint) => counts && (counts.find(({ customerId }) => customerId === id)?._count ?? 0);
        return { data: rows.map((row) => toRow(row, orderCount(row.id))), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/customers/{id}",
      summary: "One customer with their newest orders, leads and complaints",
      access: { kind: "staff", permission: "customers:read" },
      params: idParams,
      responses: { 200: { description: "The customer", schema: detailView } },
      handler: ({ staff, params }) => showCustomer(db, staff, params.id),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/customers/{id}/block",
      summary: "Block an account and end its sessions",
      access: { kind: "staff", permission: "customers:update" },
      params: idParams,
      body: z.object({ reason: text(500) }),
      responses: { 200: { description: "Blocked", schema: detailView } },
      handler: ({ body, ...caller }) => setStatus(caller, "DISABLED", body.reason),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/customers/{id}/unblock",
      summary: "Let a blocked customer log in again",
      access: { kind: "staff", permission: "customers:update" },
      params: idParams,
      responses: { 200: { description: "Unblocked", schema: detailView } },
      handler: (caller) => setStatus(caller, "ACTIVE"),
    }),
  ];
}
