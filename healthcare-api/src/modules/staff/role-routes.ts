import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { ALL_PERMISSIONS, MODULE_KEYS, MODULES, ROLE_KEYS, SUPERADMIN_ONLY, type Permission } from "../access/catalogue.js";
import { writeAudit } from "../audit/audit.js";

const roleId = z.enum(ROLE_KEYS);
const permission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
const roleView = z
  .object({
    id: roleId,
    name: z.string(),
    scope: z.enum(["ALL", "TEAM", "OWN"]),
    needsModules: z.boolean(),
    requiresTwoFactor: z.boolean(),
    /** The Superadmin role is fixed, so the business can never be locked out. */
    editable: z.boolean(),
    permissions: z.array(permission),
  })
  .openapi("Role");
const catalogueView = z
  .object({
    modules: z.array(z.object({ key: z.enum(MODULE_KEYS), label: z.string(), permissions: z.array(z.object({ key: permission, superadminOnly: z.boolean() })) })),
    roles: z.array(roleView),
  })
  .openapi("PermissionMatrix");

export function roleRoutes(services: Services): RouteDefinition[] {
  const load = async (db: Pick<Services["db"], "role">) => {
    const rows = await db.role.findMany({ include: { permissions: { include: { permission: true } } }, orderBy: { id: "asc" } });
    return rows.map((row) => ({
      ...row,
      dbId: row.id,
      id: row.key,
      editable: row.key !== "superadmin",
      permissions: row.permissions.map((item) => item.permission.key),
    }));
  };
  const loadOne = async (db: Pick<Services["db"], "role">, id: string) => {
    const role = (await load(db)).find((item) => item.id === id);
    if (!role) throw new AppError("NOT_FOUND", "We could not find this role.");
    return role;
  };
  const params = z.object({ id: roleId });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/roles",
      summary: "The permission matrix",
      access: { kind: "staff", permission: "roles:read" },
      responses: { 200: { description: "Every module, permission and role", schema: catalogueView } },
      handler: async () => ({
        modules: MODULE_KEYS.map((key) => ({
          key,
          label: MODULES[key].label,
          permissions: ALL_PERMISSIONS.filter((item) => item.startsWith(`${key}:`)).map((item) => ({ key: item, superadminOnly: SUPERADMIN_ONLY.has(item) })),
        })),
        roles: await load(services.db),
      }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/roles/{id}/permissions",
      summary: "One role and its permissions",
      access: { kind: "staff", permission: "roles:read" },
      params,
      responses: { 200: { description: "The role", schema: roleView } },
      handler: ({ params: { id } }) => loadOne(services.db, id),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/roles/{id}/permissions",
      summary: "Replace a role's permissions",
      access: { kind: "staff", permission: "roles:update", recentTwoFactor: true },
      params,
      body: z.object({ permissions: z.array(permission).max(ALL_PERMISSIONS.length) }),
      responses: { 200: { description: "Saved. It applies from the next request.", schema: roleView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        services.db.$transaction(async (tx) => {
          if (id === "superadmin") throw new AppError("FORBIDDEN", "The Superadmin role cannot be changed.");
          const wanted = new Set(body.permissions);
          if ([...wanted].some((key) => SUPERADMIN_ONLY.has(key))) throw new AppError("FORBIDDEN", "Some of these permissions belong only to the Superadmin.");
          const role = await loadOne(tx, id);
          const rows = await tx.permission.findMany({ where: { key: { in: [...wanted] } } });
          await tx.rolePermission.deleteMany({ where: { roleId: role.dbId } });
          await tx.rolePermission.createMany({ data: rows.map((row) => ({ roleId: role.dbId, permissionId: row.id })) });
          const before = new Set(role.permissions);
          await writeAudit(tx, meta, {
            actor: { type: "STAFF", id: staff.publicId },
            action: "role.permissions_changed",
            entity: { type: "role", id },
            changes: { added: [...wanted].filter((key) => !before.has(key)), removed: [...before].filter((key) => !wanted.has(key as Permission)) },
          });
          return loadOne(tx, id);
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/roles/{id}/two-factor-policy",
      summary: "Choose whether a role must use 2FA",
      access: { kind: "staff", permission: "two_factor:update", recentTwoFactor: true },
      params,
      body: z.object({ required: z.boolean() }),
      responses: { 200: { description: "Saved. People without 2FA must set it up on their next request.", schema: roleView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        services.db.$transaction(async (tx) => {
          if (id === "superadmin") throw new AppError("FORBIDDEN", "The Superadmin role always needs two-factor login.");
          const role = await loadOne(tx, id);
          if (role.requiresTwoFactor === body.required) return role;
          await tx.role.update({ where: { id: role.dbId }, data: { requiresTwoFactor: body.required } });
          await writeAudit(tx, meta, {
            actor: { type: "STAFF", id: staff.publicId },
            action: "role.two_factor_policy_changed",
            entity: { type: "role", id },
            changes: { required: { from: role.requiresTwoFactor, to: body.required } },
          });
          return loadOne(tx, id);
        }),
    }),
  ];
}
