import { dateTime, email, idParams, listOf, optionalText, orNull, pageOf, pageQuery, phone, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { assignedScope, findAssignee, type StaffPrincipal } from "../access/staff-principal.js";
import { diff, writeAudit, type RequestMeta } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { notify } from "../notifications/notify.js";
import { addActivity, CLOSED, convertLead, createLead, findOpenLead, lockLead, sameContact } from "./leads.js";

const manualSource = z.enum(["PHONE", "WALK_IN", "REFERRAL", "EVENT", "OTHER"]);
const source = z.enum(["CONTACT_FORM", "PRODUCT_FORM", "FEEDBACK_FORM", "BUSINESS_APPLICATION", "NEWSLETTER", ...manualSource.options]);
const openStatus = z.enum(["NEW", "CONTACTED", "INTERESTED", "FOLLOW_UP", "QUALIFIED", "LOST"]);
const status = z.enum([...openStatus.options, "CONVERTED"]);
const activityType = z.enum(["CREATED", "MESSAGE", "EDITED", "NOTE", "STATUS", "ASSIGNED", "REMINDER_SET", "REMINDER_DONE", "CONVERTED"]);

const named = z.object({ id: publicId, name: z.string() });
const rowFields = {
  id: publicId,
  source,
  status,
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  company: z.string().nullable(),
  product: orNull(named),
  assignee: orNull(named),
  /** When the person wrote something nobody has dealt with yet. */
  waitingSince: dateTime.nullable(),
  followUpAt: dateTime.nullable(),
  createdAt: dateTime,
};
const rowView = z.object(rowFields).openapi("LeadRow");
const detailView = z
  .object({
    ...rowFields,
    lostReason: z.string().nullable(),
    followUpNote: z.string().nullable(),
    convertedAt: dateTime.nullable(),
    updatedAt: dateTime,
    customer: orNull(named),
    organisation: orNull(named),
    /** Oldest first. `by` is empty when the person or the system did it. */
    activities: z.array(
      z.object({ id: z.string(), type: activityType, by: z.string().nullable(), body: z.string().nullable(), data: z.record(z.string(), z.unknown()).nullable(), createdAt: dateTime }),
    ),
    /** Other leads this employee may see with the same email or phone. */
    others: z.array(rowView),
    /** Accounts that can be linked on conversion. */
    matches: z.object({ customers: z.array(z.object({ id: publicId, name: z.string(), email: z.string() })), organisations: z.array(named) }),
  })
  .openapi("Lead");

const contactFields = { name: text(120), email: email.nullable(), phone: phone.nullable(), company: optionalText(200), productId: publicId.nullable() };
const reachable = ({ email, phone }: { email: string | null; phone: string | null }) => email !== null || phone !== null;
const UNREACHABLE = { path: ["email"], message: "Enter an email address or a phone number." };

const rowInclude = { product: true, assignedStaff: true } satisfies Prisma.LeadInclude;
const include = { ...rowInclude, customer: true, organisation: true, activities: { include: { staff: true }, orderBy: { id: "asc" } } } satisfies Prisma.LeadInclude;

const toNamed = (row: { publicId: string; name: string } | null) => row && { id: row.publicId, name: row.name };
const toRow = (row: Prisma.LeadGetPayload<{ include: typeof rowInclude }>) => ({
  id: row.publicId,
  source: row.source,
  status: row.status,
  name: row.name,
  email: row.email,
  phone: row.phone,
  company: row.company,
  product: toNamed(row.product),
  assignee: toNamed(row.assignedStaff),
  waitingSince: row.waitingSince?.toISOString() ?? null,
  followUpAt: row.followUpAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

/** Only a confirmed email or phone proves that an account belongs to this person. */
async function findMatches(tx: Transaction, { email, phone }: { email: string | null; phone: string | null }) {
  const customers = await tx.customer.findMany({
    where: { status: { not: "ANONYMISED" }, OR: [...(email ? [{ email, emailVerifiedAt: { not: null } }] : []), ...(phone ? [{ verifiedPhone: phone }] : [])] },
    orderBy: { id: "asc" },
  });
  const owned = { members: { some: { role: "OWNER" as const, status: "ACTIVE" as const, customerId: { in: customers.map(({ id }) => id) } } } };
  const organisations = await tx.organisation.findMany({
    where: { status: "APPROVED", OR: [owned, ...(phone ? [{ contactPhone: phone }] : [])] },
    orderBy: { id: "asc" },
  });
  return { customers, organisations };
}

async function readLead(tx: Transaction, staff: StaffPrincipal, id: bigint) {
  const row = await tx.lead.findUniqueOrThrow({ where: { id }, include });
  const others = await tx.lead.findMany({
    where: { id: { not: id }, AND: [assignedScope(staff), sameContact(row)] },
    include: rowInclude,
    orderBy: { id: "desc" },
    take: 10,
  });
  const matches = row.status === "CONVERTED" ? { customers: [], organisations: [] } : await findMatches(tx, row);
  return {
    ...toRow(row),
    lostReason: row.lostReason,
    followUpNote: row.followUpNote,
    convertedAt: row.convertedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    customer: toNamed(row.customer),
    organisation: row.organisation && { id: row.organisation.publicId, name: row.organisation.legalName },
    activities: row.activities.map(({ id: activityId, type, staff: by, body, data, createdAt }) => ({ id: String(activityId), type, by: by?.name ?? null, body, data, createdAt: createdAt.toISOString() })),
    others: others.map(toRow),
    matches: {
      customers: matches.customers.map((customer) => ({ id: customer.publicId, name: customer.name, email: customer.email })),
      organisations: matches.organisations.map(({ publicId: organisationId, legalName }) => ({ id: organisationId, name: legalName })),
    },
  };
}

async function findProduct(tx: Transaction, id: string | null) {
  const product = id ? await tx.product.findUnique({ where: { publicId: id } }) : null;
  if (id && !product) throw fieldError("productId", "Choose a product from the list.");
  return product;
}

/** The chosen account, which must be one of those shown for the lead. */
function pick<T extends { publicId: string }>(rows: T[], id: string | null, path: string): T | null {
  const row = rows.find((item) => item.publicId === id) ?? null;
  if (id && !row) throw fieldError(path, "Choose one of the accounts that match this lead.");
  return row;
}

const NO_REMINDER = { followUpAt: null, followUpNote: null, followUpRemindedAt: null };

export function leadAdminRoutes({ db }: Services): RouteDefinition[] {
  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  type Locked = Awaited<ReturnType<typeof lockLead>>;
  type Change = { action: string; data?: Prisma.LeadUncheckedUpdateInput; changes?: Record<string, unknown> };

  /** Changes a lead this employee may see, and records it. Names, contact details and written text stay out of the audit log. */
  const change = ({ staff, meta, params }: Caller, plan: (tx: Transaction, row: Locked) => Promise<Change | null>) =>
    busyTransaction(db, async (tx) => {
      const row = await lockLead(tx, { publicId: params.id, AND: [assignedScope(staff)] });
      const planned = await plan(tx, row);
      if (planned) {
        const { action, data = {}, changes } = planned;
        await tx.lead.update({ where: { id: row.id }, data });
        await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "lead", id: row.publicId }, ...(changes && { changes }) });
      }
      return readLead(tx, staff, row.id);
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/leads",
      summary: "Leads, newest first. With a reminder filter: earliest reminder first",
      access: { kind: "staff", permission: "leads:read" },
      query: z.object({
        ...pageQuery,
        status: status.optional(),
        source: source.optional(),
        assigned: z.enum(["me", "none"]).optional(),
        waiting: z.literal("true").optional(),
        followUp: z.enum(["due", "planned"]).optional(),
        open: z.literal("true").optional(),
      }),
      responses: { 200: { description: "Only leads this employee may see", schema: listOf(rowView) } },
      async handler({ staff, query }) {
        const { q, assigned, waiting, followUp, open, page, pageSize } = query;
        const now = new Date();
        // Phone numbers are stored without spaces, brackets and hyphens.
        const digits = q?.replaceAll(/[\s()-]/g, "").replace(/^0/, "");
        const where: Prisma.LeadWhereInput = {
          AND: [
            assignedScope(staff),
            query.status ? { status: query.status } : {},
            query.source ? { source: query.source } : {},
            assigned ? { assignedStaffId: assigned === "me" ? staff.id : null } : {},
            waiting ? { waitingSince: { not: null } } : {},
            followUp ? { followUpAt: followUp === "due" ? { lte: now } : { gt: now } } : {},
            open ? { status: { notIn: CLOSED } } : {},
            q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }, { company: { contains: q } }, ...(digits ? [{ phone: { contains: digits } }] : [])] } : {},
          ],
        };
        const [rows, total] = await Promise.all([
          db.lead.findMany({ where, include: rowInclude, orderBy: followUp ? [{ followUpAt: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          db.lead.count({ where }),
        ]);
        return { data: rows.map(toRow), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads",
      summary: "Add a lead by hand. When the person already has an open lead, only with `anyway`",
      access: { kind: "staff", permission: "leads:create" },
      body: z.object({ ...contactFields, source: manualSource, note: optionalText(3000), anyway: z.boolean() }).refine(reachable, UNREACHABLE),
      responses: { 201: { description: "Added. An employee who sees only their own records looks after it.", schema: detailView } },
      handler: ({ staff, meta, body: { anyway, productId, note, ...person } }) =>
        busyTransaction(db, async (tx) => {
          // Says nothing about the other lead, because it may belong to someone else.
          if (!anyway && (await findOpenLead(tx, person))) throw new AppError("CONFLICT", "There is already an open lead with this email or phone. You can still add this one.");
          const product = await findProduct(tx, productId);
          const lead = await createLead(tx, { ...person, product, message: note }, { staffId: staff.id, assignedStaffId: staff.scope === "OWN" ? staff.id : null });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "lead.created", entity: { type: "lead", id: lead.publicId }, changes: { source: person.source } });
          return readLead(tx, staff, lead.id);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/leads/{id}",
      summary: "One lead with its history, other leads of the same person and accounts that match",
      access: { kind: "staff", permission: "leads:read" },
      params: idParams,
      responses: { 200: { description: "The lead", schema: detailView } },
      async handler({ staff, params }) {
        const { id } = found(await db.lead.findFirst({ where: { publicId: params.id, AND: [assignedScope(staff)] } }), "lead");
        return readLead(db, staff, id);
      },
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/leads/{id}",
      summary: "Correct the details of a lead. `updatedAt` is the one the employee was looking at",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ ...contactFields, updatedAt: dateTime }).refine(reachable, UNREACHABLE),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { updatedAt, productId, ...person }, ...caller }) =>
        change(caller, async (tx, row) => {
          // The form sends every field, so an old one would undo what a colleague has just corrected.
          if (row.updatedAt.getTime() !== new Date(updatedAt).getTime()) throw new AppError("CONFLICT", STALE);
          const product = await findProduct(tx, productId);
          const before = row.productId ? await tx.product.findUnique({ where: { id: row.productId } }) : null;
          const { name, email, phone, company } = row;
          const changed = { ...diff({ name, email, phone, company }, person), ...(product?.id !== before?.id && { product: { from: before?.name ?? null, to: product?.name ?? null } }) };
          const fields = Object.keys(changed);
          if (!fields.length) return null;
          await addActivity(tx, row.id, "EDITED", { staffId: caller.staff.id, data: changed as Prisma.InputJsonObject });
          return { action: "lead.edited", data: { ...person, productId: product?.id ?? null }, changes: { fields } };
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/admin/leads/{id}",
      summary: "Delete a lead and its history: spam, or a person without an account who asks for it",
      access: { kind: "staff", permission: "leads:delete" },
      params: idParams,
      responses: { 204: { description: "Deleted" } },
      handler: ({ staff, meta, params }) =>
        busyTransaction(db, async (tx) => {
          const row = await lockLead(tx, { publicId: params.id, AND: [assignedScope(staff)] });
          await tx.lead.delete({ where: { id: row.id } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "lead.deleted", entity: { type: "lead", id: row.publicId }, changes: { source: row.source, status: row.status } });
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads/{id}/notes",
      summary: "Add a note to the history",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ body: text(3000) }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { body }, ...caller }) =>
        change(caller, async (tx, row) => {
          await addActivity(tx, row.id, "NOTE", { staffId: caller.staff.id, body });
          return { action: "lead.note_added", data: { waitingSince: null } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads/{id}/status",
      summary: "Change the status. A lost lead needs a reason, and can be opened again",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z
        .object({ status: openStatus, reason: optionalText(500) })
        .refine((body) => body.status !== "LOST" || body.reason !== null, { path: ["reason"], message: "Say why this lead was lost." }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { status: to, reason }, ...caller }) =>
        change(caller, async (tx, row) => {
          if (row.status === "CONVERTED") throw new AppError("CONFLICT", "This lead is already converted, so its status can no longer change.");
          if (row.status === to) throw new AppError("CONFLICT", "This lead already has this status. Refresh the page.");
          const moved = { from: row.status, to };
          await addActivity(tx, row.id, "STATUS", { staffId: caller.staff.id, body: reason, data: moved });
          const lost = to === "LOST";
          return { action: "lead.status_changed", data: { status: to, lostReason: lost ? reason : null, waitingSince: null, ...(lost && NO_REMINDER) }, changes: { status: moved } };
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/leads/{id}/follow-up",
      summary: "Set the reminder. It replaces the open one",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ at: dateTime, note: optionalText(500) }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { at, note }, ...caller }) =>
        change(caller, async (tx, row) => {
          const followUpAt = new Date(at);
          if (followUpAt <= new Date()) throw fieldError("at", "Choose a time in the future.");
          if (CLOSED.includes(row.status)) throw new AppError("CONFLICT", "This lead is closed, so it needs no reminder.");
          await addActivity(tx, row.id, "REMINDER_SET", { staffId: caller.staff.id, body: note, data: { at: followUpAt.toISOString() } });
          return {
            action: "lead.reminder_set",
            data: { followUpAt, followUpNote: note, followUpRemindedAt: null, waitingSince: null },
            changes: { at: { from: row.followUpAt?.toISOString() ?? null, to: followUpAt.toISOString() } },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads/{id}/follow-up/done",
      summary: "Close the open reminder",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ note: optionalText(3000) }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body: { note }, ...caller }) =>
        change(caller, async (tx, row) => {
          if (!row.followUpAt) throw new AppError("CONFLICT", "This lead has no open reminder. Refresh the page.");
          await addActivity(tx, row.id, "REMINDER_DONE", { staffId: caller.staff.id, body: note, data: { at: row.followUpAt.toISOString() } });
          return { action: "lead.reminder_done", data: { ...NO_REMINDER, waitingSince: null } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads/{id}/assign",
      summary: "Give a lead to an employee, or to nobody",
      access: { kind: "staff", permission: "leads:assign" },
      params: idParams,
      body: z.object({ employeeId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, row) => {
          const assignee = body.employeeId ? await findAssignee(tx, caller.staff, body.employeeId, "leads") : null;
          const before = row.assignedStaff;
          if (before?.id === assignee?.id) return null;
          const { id } = await addActivity(tx, row.id, "ASSIGNED", { staffId: caller.staff.id, data: { from: before?.name ?? null, to: assignee?.name ?? null } });
          if (assignee && assignee.id !== caller.staff.id) {
            await notify(tx, { template: "staff.lead_assigned", about: { lead: row.publicId }, to: { email: assignee.email }, key: String(id) });
          }
          return {
            action: "lead.assigned",
            data: { assignedStaffId: assignee?.id ?? null },
            changes: { assignee: { from: before?.publicId ?? null, to: assignee?.publicId ?? null } },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/leads/{id}/convert",
      summary: "Mark a lead as won and link the account that belongs to it",
      access: { kind: "staff", permission: "leads:update" },
      params: idParams,
      body: z.object({ customerId: publicId.nullable(), organisationId: publicId.nullable() }),
      responses: { 200: { description: "Converted. The history stays.", schema: detailView } },
      handler: ({ body, ...caller }) =>
        change(caller, async (tx, row) => {
          if (row.status === "CONVERTED") throw new AppError("CONFLICT", "This lead is already converted.");
          const { customers, organisations } = await findMatches(tx, row);
          const [customer, organisation] = [pick(customers, body.customerId, "customerId"), pick(organisations, body.organisationId, "organisationId")];
          // A business application is already linked to the account that sent it.
          let customerId = customer?.id ?? row.customerId;
          if (!customerId && customers.length > 1) throw fieldError("customerId", "More than one account matches. Choose the right one.");
          customerId ??= customers[0]?.id ?? null;
          await convertLead(tx, row, { customerId, organisationId: organisation?.id ?? row.organisationId }, caller.staff.id);
          return { action: "lead.converted", changes: { status: { from: row.status, to: "CONVERTED" } } };
        }),
    }),
  ];
}
