/**
 * Every permission in the system, from docs/RBAC_PERMISSION_MATRIX.md.
 * Letters: C create, R read, U update, D delete or archive, X export, A approve, S assign.
 */
const LETTERS = {
  C: "create",
  R: "read",
  U: "update",
  D: "delete",
  X: "export",
  A: "approve",
  S: "assign",
} as const;

export type Action = (typeof LETTERS)[keyof typeof LETTERS];

type ModuleRow = { label: string; superadmin: string; admin: string; manager: string; staff: string; superadminOnly?: string };

export const MODULES = {
  dashboard: { label: "Dashboard", superadmin: "R", admin: "R", manager: "R", staff: "R" },
  products: { label: "Products, categories, brands", superadmin: "CRUDXA", admin: "CRUDXA", manager: "CRUX", staff: "CRU" },
  compliance: { label: "Compliance review", superadmin: "CRUDXA", admin: "CRUDXA", manager: "R", staff: "R" },
  pricing: { label: "Price lists, discounts, coupons", superadmin: "CRUDXA", admin: "CRUDXA", manager: "R", staff: "R" },
  tax: { label: "Tax rates", superadmin: "CRUDX", admin: "R", manager: "R", staff: "" },
  stock: { label: "Stock and batches", superadmin: "CRUXA", admin: "CRUXA", manager: "CRUX", staff: "CRU" },
  recalls: { label: "Batch recall", superadmin: "CRUXA", admin: "CRUXA", manager: "R", staff: "R" },
  orders: { label: "Orders", superadmin: "CRUXAS", admin: "CRUXAS", manager: "CRUXS", staff: "RU" },
  quotes: { label: "Quotes", superadmin: "CRUXAS", admin: "CRUXAS", manager: "CRUXAS", staff: "CRU" },
  bank_transfers: { label: "Bank transfer confirmation", superadmin: "RUA", admin: "RUA", manager: "RU", staff: "" },
  returns: { label: "Returns", superadmin: "CRUXAS", admin: "CRUXAS", manager: "CRUXAS", staff: "CRU" },
  refunds: { label: "Refunds", superadmin: "CRXA", admin: "CRXA", manager: "CRA", staff: "CR" },
  invoices: { label: "Invoices and credit notes", superadmin: "CRX", admin: "CRX", manager: "R", staff: "R" },
  customers: { label: "Customers", superadmin: "CRUDX", admin: "CRUDX", manager: "RU", staff: "R" },
  organisations: { label: "Business accounts", superadmin: "CRUDXAS", admin: "CRUDXAS", manager: "RUAS", staff: "RU" },
  leads: { label: "Leads and reminders", superadmin: "CRUDXAS", admin: "CRUDXAS", manager: "CRUDXS", staff: "CRU" },
  complaints: { label: "Complaints", superadmin: "CRUXS", admin: "CRUXS", manager: "CRUS", staff: "RU" },
  cms: { label: "Pages, articles, media", superadmin: "CRUDA", admin: "CRUDA", manager: "CRUDA", staff: "CRU" },
  reviews: { label: "Product review moderation", superadmin: "RUDA", admin: "RUDA", manager: "RUDA", staff: "R" },
  reports: { label: "Reports", superadmin: "RX", admin: "RX", manager: "R", staff: "" },
  employees: { label: "Employees", superadmin: "CRUD", admin: "CRUD", manager: "R", staff: "" },
  roles: { label: "Roles, permissions, module assignment", superadmin: "CRUD", admin: "R", manager: "", staff: "", superadminOnly: "CUD" },
  two_factor: { label: "2FA policy and 2FA reset", superadmin: "RU", admin: "", manager: "", staff: "", superadminOnly: "RU" },
  notifications: { label: "Notification templates", superadmin: "CRUD", admin: "CRUD", manager: "R", staff: "" },
  settings: { label: "Business settings", superadmin: "RU", admin: "RU", manager: "", staff: "" },
  integrations: { label: "Integration and security settings", superadmin: "RU", admin: "", manager: "", staff: "", superadminOnly: "RU" },
  audit: { label: "Audit log", superadmin: "RX", admin: "R", manager: "", staff: "" },
} as const satisfies Record<string, ModuleRow>;

export type ModuleKey = keyof typeof MODULES;
export type Permission = `${ModuleKey}:${Action}`;
export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

export const ROLE_KEYS = ["superadmin", "admin", "manager", "staff"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

const expand = (module: ModuleKey, letters: string): Permission[] =>
  [...letters].map((letter) => `${module}:${LETTERS[letter as keyof typeof LETTERS]}` as const);

/** The starting matrix. A Superadmin can change it later, except for the protected parts below. */
export const defaultPermissions = (role: RoleKey): Permission[] => MODULE_KEYS.flatMap((module) => expand(module, MODULES[module][role]));

/** The Superadmin row holds every action a module has, so it is also the full list. */
export const ALL_PERMISSIONS = defaultPermissions("superadmin");

/** Protected rule 1: these can never be given to another role. */
export const SUPERADMIN_ONLY: ReadonlySet<Permission> = new Set(
  MODULE_KEYS.flatMap((module) => {
    const row: ModuleRow = MODULES[module];
    return expand(module, row.superadminOnly ?? "");
  }),
);

export const ROLES: Record<RoleKey, { name: string; scope: "ALL" | "TEAM" | "OWN"; needsModules: boolean; requiresTwoFactor: boolean }> = {
  superadmin: { name: "Superadmin", scope: "ALL", needsModules: false, requiresTwoFactor: true },
  admin: { name: "Admin", scope: "ALL", needsModules: false, requiresTwoFactor: true },
  manager: { name: "Manager", scope: "TEAM", needsModules: true, requiresTwoFactor: true },
  staff: { name: "Staff", scope: "OWN", needsModules: true, requiresTwoFactor: false },
};
