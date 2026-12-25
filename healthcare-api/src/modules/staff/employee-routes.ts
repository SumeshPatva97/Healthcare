import { dateTime, email, idParams, listOf, pageOf, pageQuery, phone, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { MODULE_KEYS, ROLE_KEYS, type RoleKey } from "../access/catalogue.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { diff, writeAudit, type Actor } from "../audit/audit.js";
import { turnOffTwoFactor } from "../identity/login.js";
import { revokeAllSessions } from "../identity/sessions.js";
import { issueInvite, sendInvite } from "./invite.js";

const employeeView = z
  .object({
    id: publicId,
    name: z.string(),
    role: z.enum(ROLE_KEYS),
    /** An Admin sees only the name of a Superadmin, so these are empty. */
    email: z.string().nullable(),
    phone: z.string().nullable(),
    status: z.enum(["INVITED", "ACTIVE", "DISABLED"]).nullable(),
    manager: z.object({ id: publicId, name: z.string() }).nullable(),
    modules: z.array(z.enum(MODULE_KEYS)),
    hasTwoFactor: z.boolean().nullable(),
    lastLoginAt: dateTime.nullable(),
  })
  .openapi("Employee");

const include = {
  role: true,
  modules: true,
  manager: { select: { publicId: true, name: true } },
  totp: { select: { confirmedAt: true } },
} satisfies Prisma.StaffUserInclude;
type Row = Prisma.StaffUserGetPayload<{ include: typeof include }>;

const mayManage = (viewer: StaffPrincipal, target: RoleKey) =>
  viewer.role === "superadmin" || (viewer.role === "admin" && (target === "manager" || target === "staff"));

function toView(row: Row, viewer: StaffPrincipal) {
  const role = row.role.key as RoleKey;
  const base = { id: row.publicId, name: row.name, role };
  if (role === "superadmin" && viewer.role !== "superadmin") {
    return { ...base, email: null, phone: null, status: null, manager: null, modules: [], hasTwoFactor: null, lastLoginAt: null };
  }
  return {
    ...base,
    email: row.email,
    phone: row.phone,
    status: row.status,
    manager: row.manager && { id: row.manager.publicId, name: row.manager.name },
    modules: row.modules.map(({ module }) => module),
    hasTwoFactor: Boolean(row.totp?.confirmedAt),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  };
}

const visibleTo = (staff: StaffPrincipal): Prisma.StaffUserWhereInput => {
  if (staff.scope === "ALL") return {};
  return staff.scope === "TEAM" ? { OR: [{ id: staff.id }, { managerId: staff.id }] } : { id: staff.id };
};

const actor = (staff: StaffPrincipal): Actor => ({ type: "STAFF", id: staff.publicId });
const invalid = (path: string, message: string) => new AppError("VALIDATION_FAILED", "Some details need correcting.", [{ path, message }]);

async function find(tx: Transaction, viewer: StaffPrincipal, id: string): Promise<Row> {
  const row = await tx.staffUser.findFirst({ where: { publicId: id, AND: [visibleTo(viewer)] }, include });
  if (!row) throw new AppError("NOT_FOUND", "We could not find this employee.");
  return row;
}

/** Loads someone else's account for a change. Protected rules 2 and 3 apply here. */
async function findToManage(tx: Transaction, staff: StaffPrincipal, id: string): Promise<Row> {
  const row = await find(tx, staff, id);
  if (row.id === staff.id) throw new AppError("FORBIDDEN", "You cannot change your own access. Ask another Superadmin.");
  if (!mayManage(staff, row.role.key as RoleKey)) throw new AppError("FORBIDDEN", "You can only change Manager and Staff accounts.");
  return row;
}

/** Protected rule 4. Locking the rows stops two Superadmins from disabling each other at the same moment. */
async function assertAnotherSuperadmin(tx: Transaction, exceptId: bigint): Promise<void> {
  const rows = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT s.id FROM staff_users s JOIN roles r ON r.id = s.role_id
    WHERE r.\`key\` = 'superadmin' AND s.status = 'ACTIVE' ORDER BY s.id FOR UPDATE`;
  if (!rows.some(({ id }) => BigInt(id) !== exceptId)) throw new AppError("CONFLICT", "The last active Superadmin cannot be disabled or given another role.");
}

async function findManager(tx: Transaction, id: string | null, selfId?: bigint): Promise<bigint | null> {
  if (id === null) return null;
  const manager = await tx.staffUser.findFirst({ where: { publicId: id, status: { not: "DISABLED" }, role: { key: { not: "staff" } } } });
  if (!manager || manager.id === selfId || (selfId !== undefined && manager.managerId === selfId)) {
    throw invalid("managerId", "Choose another active employee who is a Manager or above.");
  }
  return manager.id;
}

const details = { name: text(120), phone: phone.nullable().optional(), managerId: publicId.nullable().optional() };

export function employeeRoutes(services: Services): RouteDefinition[] {
  const oneEmployee = { 200: { description: "The employee", schema: employeeView } };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/employees",
      summary: "List employees",
      access: { kind: "staff", permission: "employees:read" },
      query: z.object({ ...pageQuery, status: z.enum(["INVITED", "ACTIVE", "DISABLED"]).optional(), module: z.enum(MODULE_KEYS).optional() }),
      responses: { 200: { description: "Employees the caller may see", schema: listOf(employeeView) } },
      async handler({ staff, query }) {
        const { q, status, module, page, pageSize } = query;
        // A Superadmin's email is hidden from others, so it must not be searchable by them either.
        const emailSearch: Prisma.StaffUserWhereInput = {
          email: { contains: q ?? "" },
          ...(staff.role !== "superadmin" && { role: { key: { not: "superadmin" } } }),
        };
        const hidden: Prisma.StaffUserWhereInput = staff.role === "superadmin" ? {} : { role: { key: { not: "superadmin" } } };
        const where: Prisma.StaffUserWhereInput = {
          AND: [
            visibleTo(staff),
            q ? { OR: [{ name: { contains: q } }, emailSearch] } : {},
            status ? { status, ...hidden } : {},
            module ? { OR: [{ role: { needsModules: false } }, { modules: { some: { module } } }] } : {},
          ],
        };
        const [rows, total] = await Promise.all([
          services.db.staffUser.findMany({ where, include, orderBy: [{ name: "asc" }, { id: "asc" }], ...pageOf(query) }),
          services.db.staffUser.count({ where }),
        ]);
        return { data: rows.map((row) => toView(row, staff)), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/employees/{id}",
      summary: "One employee",
      access: { kind: "staff", permission: "employees:read" },
      params: idParams,
      responses: oneEmployee,
      handler: async ({ staff, params }) => toView(await find(services.db, staff, params.id), staff),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/employees",
      summary: "Invite an employee",
      access: { kind: "staff", permission: "employees:create" },
      body: z.object({ ...details, email, role: z.enum(ROLE_KEYS) }),
      responses: { 201: { description: "Invited", schema: employeeView } },
      async handler({ staff, body, meta }) {
        if (!mayManage(staff, body.role)) throw invalid("role", "You can only create Manager and Staff accounts.");
        const { row, token } = await services.db.$transaction(async (tx) => {
          if (await tx.staffUser.findUnique({ where: { email: body.email } })) throw invalid("email", "An employee with this email already exists.");
          const role = await tx.role.findUniqueOrThrow({ where: { key: body.role } });
          const created = await tx.staffUser.create({
            data: { email: body.email, name: body.name, phone: body.phone ?? null, roleId: role.id, managerId: await findManager(tx, body.managerId ?? null) },
            include,
          });
          await writeAudit(tx, meta, {
            actor: actor(staff),
            action: "employee.invited",
            entity: { type: "staff", id: created.publicId },
            changes: { email: body.email, role: body.role },
          });
          return { row: created, token: await issueInvite(tx, created.id) };
        });
        sendInvite(services, row.email, token);
        return toView(row, staff);
      },
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/employees/{id}",
      summary: "Change an employee's details",
      access: { kind: "staff", permission: "employees:update" },
      params: idParams,
      body: z.object(details).partial(),
      responses: oneEmployee,
      handler: ({ staff, params, body, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          const managerId = body.managerId === undefined ? undefined : await findManager(tx, body.managerId, row.id);
          const changes = diff(
            { name: row.name, phone: row.phone, manager: row.manager?.publicId ?? null },
            { name: body.name, phone: body.phone, manager: body.managerId },
          );
          if (!changes) return toView(row, staff);
          const saved = await tx.staffUser.update({ where: { id: row.id }, data: { name: body.name, phone: body.phone, managerId }, include });
          await writeAudit(tx, meta, { actor: actor(staff), action: "employee.updated", entity: { type: "staff", id: row.publicId }, changes });
          return toView(saved, staff);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/employees/{id}/resend-invite",
      summary: "Send a new invitation. The earlier link stops working.",
      access: { kind: "staff", permission: "employees:create" },
      params: idParams,
      responses: { 204: { description: "Sent" } },
      async handler({ staff, params, meta }) {
        const { row, token } = await services.db.$transaction(async (tx) => {
          const found = await findToManage(tx, staff, params.id);
          if (found.status !== "INVITED") throw new AppError("CONFLICT", "This employee has already joined.");
          await writeAudit(tx, meta, { actor: actor(staff), action: "employee.invite_resent", entity: { type: "staff", id: found.publicId } });
          return { row: found, token: await issueInvite(tx, found.id) };
        });
        sendInvite(services, row.email, token);
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/employees/{id}/disable",
      summary: "Disable an account and end its sessions",
      access: { kind: "staff", permission: "employees:delete" },
      params: idParams,
      responses: oneEmployee,
      handler: ({ staff, params, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          if (row.status === "DISABLED") return toView(row, staff);
          if (row.role.key === "superadmin" && row.status === "ACTIVE") await assertAnotherSuperadmin(tx, row.id);
          const saved = await tx.staffUser.update({ where: { id: row.id }, data: { status: "DISABLED" }, include });
          await revokeAllSessions(tx, "staff", row.id);
          await tx.staffToken.updateMany({ where: { ownerId: row.id, usedAt: null }, data: { usedAt: new Date() } });
          await writeAudit(tx, meta, { actor: actor(staff), action: "employee.disabled", entity: { type: "staff", id: row.publicId } });
          return toView(saved, staff);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/employees/{id}/enable",
      summary: "Enable a disabled account",
      access: { kind: "staff", permission: "employees:delete" },
      params: idParams,
      responses: oneEmployee,
      handler: ({ staff, params, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          if (row.status !== "DISABLED") throw new AppError("CONFLICT", "This account is not disabled.");
          // Someone who never accepted their invitation goes back to waiting for it.
          const saved = await tx.staffUser.update({ where: { id: row.id }, data: { status: row.passwordHash ? "ACTIVE" : "INVITED" }, include });
          await writeAudit(tx, meta, { actor: actor(staff), action: "employee.enabled", entity: { type: "staff", id: row.publicId } });
          return toView(saved, staff);
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/employees/{id}/role",
      summary: "Give an employee another role",
      access: { kind: "staff", permission: "roles:update", recentTwoFactor: true },
      params: idParams,
      body: z.object({ role: z.enum(ROLE_KEYS) }),
      responses: oneEmployee,
      handler: ({ staff, params, body, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          if (row.role.key === body.role) return toView(row, staff);
          if (row.role.key === "superadmin" && row.status === "ACTIVE") await assertAnotherSuperadmin(tx, row.id);
          const role = await tx.role.findUniqueOrThrow({ where: { key: body.role } });
          const saved = await tx.staffUser.update({ where: { id: row.id }, data: { roleId: role.id }, include });
          await writeAudit(tx, meta, {
            actor: actor(staff),
            action: "employee.role_changed",
            entity: { type: "staff", id: row.publicId },
            changes: { role: { from: row.role.key, to: body.role } },
          });
          return toView(saved, staff);
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/employees/{id}/modules",
      summary: "Choose the modules an employee can open",
      access: { kind: "staff", permission: "roles:update", recentTwoFactor: true },
      params: idParams,
      body: z.object({ modules: z.array(z.enum(MODULE_KEYS)).max(MODULE_KEYS.length) }),
      responses: oneEmployee,
      handler: ({ staff, params, body, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          const modules = [...new Set(body.modules)].sort();
          await tx.staffModuleAccess.deleteMany({ where: { staffId: row.id } });
          await tx.staffModuleAccess.createMany({ data: modules.map((module) => ({ staffId: row.id, module })) });
          await writeAudit(tx, meta, {
            actor: actor(staff),
            action: "employee.modules_changed",
            entity: { type: "staff", id: row.publicId },
            changes: { modules: { from: row.modules.map(({ module }) => module).sort(), to: modules } },
          });
          return toView(await find(tx, staff, params.id), staff);
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/employees/{id}/reset-two-factor",
      summary: "Remove 2FA after confirming the person's identity",
      access: { kind: "staff", permission: "two_factor:update", recentTwoFactor: true },
      params: idParams,
      body: z.object({ reason: text(500) }),
      responses: { 204: { description: "2FA removed and every session ended" } },
      handler: ({ staff, params, body, meta }) =>
        services.db.$transaction(async (tx) => {
          const row = await findToManage(tx, staff, params.id);
          await turnOffTwoFactor(tx, "staff", row, meta, actor(staff));
          await revokeAllSessions(tx, "staff", row.id);
          await writeAudit(tx, meta, {
            actor: actor(staff),
            action: "employee.two_factor_reset",
            entity: { type: "staff", id: row.publicId },
            changes: { reason: body.reason },
          });
        }),
    }),
  ];
}
