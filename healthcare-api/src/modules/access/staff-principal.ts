import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import type { ModuleKey, Permission, RoleKey } from "./catalogue.js";

/** Where a login stands: finished, waiting for a code, or waiting for 2FA to be set up. */
export type LoginStage = "complete" | "two_factor" | "two_factor_setup";

export type StaffPrincipal = {
  id: bigint;
  publicId: string;
  name: string;
  email: string;
  role: RoleKey;
  scope: "ALL" | "TEAM" | "OWN";
  permissions: ReadonlySet<Permission>;
  hasTwoFactor: boolean;
  stage: LoginStage;
  session: { id: bigint; twoFactorAt: Date | null };
};

/** Read again on every request, so a change to a role, module or account applies at once. */
export async function loadStaff(db: Transaction, session: { id: bigint; ownerId: bigint; twoFactorAt: Date | null }): Promise<StaffPrincipal | null> {
  const row = await db.staffUser.findUnique({
    where: { id: session.ownerId },
    include: { role: { include: { permissions: { include: { permission: true } } } }, modules: true, totp: { select: { confirmedAt: true } } },
  });
  if (!row || row.status !== "ACTIVE") return null;

  const { role } = row;
  const modules = new Set(row.modules.map(({ module }) => module));
  const granted = role.permissions.map(({ permission }) => permission).filter(({ module }) => !role.needsModules || modules.has(module));
  const hasTwoFactor = Boolean(row.totp?.confirmedAt);

  let stage: LoginStage = "complete";
  if (hasTwoFactor && !session.twoFactorAt) stage = "two_factor";
  else if (!hasTwoFactor && role.requiresTwoFactor) stage = "two_factor_setup";

  return {
    id: row.id,
    publicId: row.publicId,
    name: row.name,
    email: row.email,
    role: role.key as RoleKey,
    scope: role.scope,
    permissions: new Set(granted.map(({ key }) => key as Permission)),
    hasTwoFactor,
    stage,
    session: { id: session.id, twoFactorAt: session.twoFactorAt },
  };
}

export const can = (staff: StaffPrincipal, permission: Permission) => staff.permissions.has(permission);

type AssignedScope = { assignedStaffId?: bigint } | { OR: { assignedStaffId?: bigint | null; assignedStaff?: { managerId: bigint } }[] };

/** Limits a query to the records this employee may see. Add it to every query on assigned records. */
export function assignedScope(staff: StaffPrincipal): AssignedScope {
  if (staff.scope === "ALL") return {};
  if (staff.scope === "OWN") return { assignedStaffId: staff.id };
  return { OR: [{ assignedStaffId: null }, { assignedStaffId: staff.id }, { assignedStaff: { managerId: staff.id } }] };
}

/** The employee must be active, able to open the module, and in the assigner's team unless the assigner sees everything. */
export async function findAssignee(tx: Transaction, staff: StaffPrincipal, publicId: string, module: ModuleKey) {
  const assignee = await tx.staffUser.findFirst({
    where: {
      publicId,
      status: "ACTIVE",
      AND: [
        staff.scope === "ALL" ? {} : { OR: [{ id: staff.id }, { managerId: staff.id }] },
        { OR: [{ role: { needsModules: false } }, { modules: { some: { module } } }] },
      ],
    },
  });
  if (!assignee) {
    throw new AppError("VALIDATION_FAILED", "Some details need correcting.", [
      { path: "employeeId", message: "Choose an active employee who has access to this module." },
    ]);
  }
  return assignee;
}
