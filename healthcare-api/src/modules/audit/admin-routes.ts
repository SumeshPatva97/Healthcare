import { dateTime, dayInput, pageOf, pageQuery, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { ActorType, Prisma, type AuditLog } from "../../generated/prisma/client.js";
import { addDays, indiaDate, toDay } from "../../lib/dates.js";
import type { Database, Services } from "../../lib/services.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { text } from "../reports/builder.js";
import { fileFormat, MAX_ROWS, sendFile } from "../reports/files.js";
import { readPeriod } from "../reports/report.js";

/** The part of an action before the dot. A test compares this list with the actions in the code. */
export const AREAS = [
  "attribute", "audit", "bank_transfer", "banner", "batch", "brand", "category", "classification", "coupon", "customer", "discount", "employee", "faq",
  "grievance", "invoices", "lead", "list", "media", "menu", "message", "message_template", "order", "organisation", "page", "popup", "price", "price_list",
  "privacy_request", "product", "product_import", "quote", "redirect", "refund", "report", "return", "review", "role", "settings", "staff", "stock", "tax", "variant",
] as const;

const entryView = z
  .object({
    id: z.string(),
    at: dateTime,
    /** Employees have a name. Customers are shown by their ID only. */
    actor: z.object({ type: z.enum(ActorType), id: z.string().nullable(), name: z.string().nullable() }),
    action: z.string(),
    entity: z.object({ type: z.string(), id: z.string().nullable() }),
    /** This and the address and browser are also empty when they are hidden from this employee, see `showEntries`. */
    changes: z.record(z.string(), z.unknown()).nullable(),
    requestId: z.string().nullable(),
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
  })
  .openapi("AuditEntry");

const filters = z.object({
  from: dayInput.optional(),
  to: dayInput.optional(),
  actorType: z.enum(ActorType).optional(),
  employee: publicId.optional(),
  area: z.enum(AREAS).optional(),
  entityId: z.string().trim().min(1).max(40).optional(),
  action: z.string().trim().max(80).optional(),
});
type Filters = z.output<typeof filters>;

/** Counting stops here, because nobody pages further and a count over millions of rows takes seconds. */
const MOST = 10_000;

/** A moment as text for a file, such as "2026-12-31 18:05:09". */
export const indiaTimeText = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace("T", " ");

const periodOf = ({ from, to }: Filters) => readPeriod({ from: from ?? addDays(to ?? indiaDate(), -29), to });

/**
 * The IDs of the newest matching entries. Left alone, MySQL reads a whole year to find one record,
 * so each question names the index that answers it. Every index ends with the ID, which gives the order.
 */
async function newestIds(db: Database, { actorType, employee, area, entityId, action, ...days }: Filters, most: number): Promise<bigint[]> {
  const { start, end } = periodOf(days);
  const period = Prisma.sql`created_at >= ${start} AND created_at < ${end}`;
  // The first and last ID of the period keep every index below from reading older entries.
  const [ends] = await db.$queryRaw<{ first: bigint | null; last: bigint | null }[]>`SELECT MIN(id) AS first, MAX(id) AS last FROM audit_logs WHERE ${period}`;
  if (!ends?.first) return [];
  const where = [period, Prisma.sql`id BETWEEN ${ends.first} AND ${ends.last}`];
  let index = "PRIMARY";
  if (actorType) where.push(Prisma.sql`actor_type = ${actorType}`);
  if (area) where.push(Prisma.sql`action LIKE ${`${area}.%`}`);
  if (action) where.push(Prisma.sql`action = ${action}`);
  if (employee) where.push(Prisma.sql`actor_type = 'STAFF' AND actor_id = ${employee}`);
  // These have no ID. The index finds them at once among everything that people did.
  const nameless = actorType === "SYSTEM" || actorType === "ANONYMOUS";
  if (nameless) where.push(Prisma.sql`actor_id IS NULL`);
  if (employee || nameless) index = "audit_logs_actor_type_actor_id_id_idx";
  if (entityId) {
    index = "audit_logs_entity_type_entity_id_id_idx";
    // That index starts with the type. There are few, and MySQL jumps from one to the next.
    const types = await db.$queryRaw<{ type: string }[]>`SELECT DISTINCT entity_type AS type FROM audit_logs`;
    where.push(Prisma.sql`entity_type IN (${Prisma.join(types.map(({ type }) => type))}) AND entity_id = ${entityId}`);
  }
  const rows = await db.$queryRaw<{ id: bigint }[]>`SELECT id FROM audit_logs FORCE INDEX (${Prisma.raw(index)}) WHERE ${Prisma.join(where, " AND ")} ORDER BY id DESC LIMIT ${most}`;
  return rows.map(({ id }) => id);
}

const readRows = (db: Database, ids: bigint[]) => db.auditLog.findMany({ where: { id: { in: ids } }, orderBy: { id: "desc" } });

/**
 * Protected rule 2: others may know only the name of a Superadmin. They do not see where a Superadmin works from,
 * nor what happened to a Superadmin's own account, including failed logins by someone unknown.
 */
async function showEntries(db: Database, viewer: StaffPrincipal, rows: AuditLog[]) {
  const ids = new Set(rows.flatMap((row) => [...(row.actorType === "STAFF" ? [row.actorId] : []), ...(row.entityType === "staff" ? [row.entityId] : [])]).filter((id) => id !== null));
  const employees = await db.staffUser.findMany({ where: { publicId: { in: [...ids] } }, select: { publicId: true, name: true, role: { select: { key: true } } } });
  const names = new Map(employees.map((person) => [person.publicId, person.name]));
  // An account that cannot be found stays hidden too, so a gap in the data never shows too much.
  const open = new Set(employees.filter(({ role }) => role.key !== "superadmin").map((person) => person.publicId));
  const hidden = (id: string | null) => viewer.role !== "superadmin" && id !== null && !open.has(id);

  return rows.map((row) => {
    const ownAccount = row.entityType === "staff" && hidden(row.entityId);
    const place = ownAccount || (row.actorType === "STAFF" && hidden(row.actorId));
    return {
      id: String(row.id),
      at: row.createdAt.toISOString(),
      actor: { type: row.actorType, id: row.actorId, name: names.get(row.actorId ?? "") ?? null },
      action: row.action,
      entity: { type: row.entityType, id: row.entityId },
      changes: ownAccount ? null : (row.changes as Record<string, unknown> | null),
      requestId: row.requestId,
      ip: place ? null : row.ip,
      userAgent: place ? null : row.userAgent,
    };
  });
}

/** Reading and downloading only. Nothing can change the log, and the API's database account could not do it either. */
export function auditAdminRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/audit-logs",
      summary: "Who did what, newest first. Without dates: the last 30 days",
      access: { kind: "staff", permission: "audit:read" },
      query: filters.extend({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: {
        200: {
          description: "`more` means that there are more entries than `total`, and only the newest can be opened",
          schema: z.object({ data: z.array(entryView), meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number(), more: z.boolean() }) }),
        },
      },
      async handler({ staff, query: { page, pageSize, ...query } }) {
        const ids = await newestIds(db, query, MOST + 1);
        const total = Math.min(ids.length, MOST);
        const { skip, take } = pageOf({ page, pageSize });
        const rows = await readRows(db, ids.slice(skip, Math.min(skip + take, MOST)));
        return { data: await showEntries(db, staff, rows), meta: { page, pageSize, total, more: ids.length > MOST } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/audit-logs/export",
      summary: "The same entries as a CSV or Excel file",
      access: { kind: "staff", permission: "audit:export" },
      query: filters.extend({ format: fileFormat }),
      responses: { 200: { description: "The file" } },
      handler({ staff, meta, res, query: { format, ...query } }) {
        const { from, to } = periodOf(query);
        const days = { from: toDay(from), to: toDay(to) };
        return sendFile(services, {
          caller: { staff, meta, res },
          format,
          fileName: `healtheasy-audit-log-${days.from}-${days.to}`,
          audit: { action: "audit.exported", entity: { type: "audit" }, changes: { ...query, ...days } },
          async sheets() {
            const entries = await showEntries(db, staff, await readRows(db, await newestIds(db, query, MAX_ROWS + 1)));
            return [
              {
                title: "Audit log",
                columns: ["Time in India", "Done by", "Name", "ID", "Action", "Record", "Record ID", "Changes", "Request ID", "Internet address", "Browser"].map(text),
                // Excel refuses a file with more than 32,767 characters in one cell.
                rows: entries.map(({ at, actor, action, entity, changes, ...rest }) => [
                  indiaTimeText(new Date(at)), actor.type, actor.name, actor.id, action, entity.type, entity.id, changes && JSON.stringify(changes).slice(0, 32_000), rest.requestId, rest.ip, rest.userAgent,
                ]),
              },
            ];
          },
        });
      },
    }),
  ];
}
