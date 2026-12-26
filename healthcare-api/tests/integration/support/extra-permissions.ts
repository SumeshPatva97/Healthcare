import type { Permission } from "../../../src/modules/access/catalogue.js";
import type * as Principal from "../../../src/modules/access/staff-principal.js";

/**
 * Permissions given to one employee on top of their role. The test files run at the same time on one database,
 * so a test may never change the shared roles for this. To use it, a test file writes:
 * vi.mock("../../src/modules/access/staff-principal.js", async (original) => (await import("./support/extra-permissions.js")).withExtras(original));
 */
export const extraPermissions = new Map<bigint, Permission[]>();

export async function withExtras(original: () => Promise<unknown>): Promise<typeof Principal> {
  const module = (await original()) as typeof Principal;
  return {
    ...module,
    async loadStaff(...args) {
      const staff = await module.loadStaff(...args);
      return staff && { ...staff, permissions: new Set([...staff.permissions, ...(extraPermissions.get(staff.id) ?? [])]) };
    },
  };
}
