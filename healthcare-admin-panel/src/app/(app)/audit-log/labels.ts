import type { components, paths } from "@/lib/api/schema";
import { formatDateTime, formatPaise, formatRate, words } from "@/lib/labels";

type Entry = components["schemas"]["AuditEntry"];
type Query = NonNullable<paths["/v1/admin/audit-logs"]["get"]["parameters"]["query"]>;
export type Area = NonNullable<Query["area"]>;

/** What an action is about: the first words of each line. */
const subjects: Record<Area, string> = {
  attribute: "Product attribute", audit: "Audit log", bank_transfer: "Bank transfer", banner: "Banner", batch: "Batch", brand: "Brand", category: "Category", classification: "Product class",
  coupon: "Coupon", customer: "Customer", discount: "Discount", employee: "Employee", faq: "FAQ", grievance: "Complaint", invoices: "Invoices", lead: "Lead", list: "List", media: "Image",
  menu: "Menu", message: "Message", message_template: "Message text", order: "Order", organisation: "Business account", page: "Page", popup: "Pop-up", price: "Price", price_list: "Price list",
  privacy_request: "Data request", product: "Product", product_import: "Product import", quote: "Quote", redirect: "Redirect", refund: "Refund", report: "Report", return: "Return",
  review: "Review", role: "Role", settings: "Settings", staff: "Employee", stock: "Stock", tax: "Tax rate", variant: "Product variant",
};
export const AREAS = Object.keys(subjects) as Area[];
/** Changes to an employee's account and their logins are two areas about the same people. */
export const areaLabel = (area: Area) => (area === "staff" ? "Employee logins" : area === "employee" ? "Employee accounts" : subjects[area]);

export const people = { STAFF: "Employees", CUSTOMER: "Customers", ANONYMOUS: "People who were not logged in", SYSTEM: "The system" } as const;
export const PEOPLE = Object.keys(people) as (keyof typeof people)[];

const SPECIAL: Partial<Record<string, string>> = {
  "customer.password_accepted": "Customer entered the right password",
  "order.attention_cleared": "Order warning cleared",
  "organisation.info_requested": "Business asked for more information",
  "privacy_request.copy_made": "Copy of a customer's data made",
  "refund.destination_viewed": "Bank details for a refund opened",
  "refund.self_approved": "Refund approved by the person who asked for it",
  "staff.password_accepted": "Employee entered the right password",
  "tax.rate_changed": "Tax rate changed",
};

/** "order.dispatched" becomes "Order dispatched". */
export function happened(action: string): string {
  const [area = "", event = ""] = action.split(".");
  return SPECIAL[action] ?? `${subjects[area as Area] ?? words(area)} ${event === "exported" ? "downloaded" : event.replaceAll("_", " ").replace("two factor", "two-factor")}`;
}

export function who({ type, name }: Entry["actor"]): string {
  if (type === "STAFF") return name ?? "An employee";
  return type === "CUSTOMER" ? "A customer" : type === "SYSTEM" ? "The system" : "Someone who was not logged in";
}

/** Records with a page of their own. */
const PAGES: Partial<Record<string, { name: string; path: string; permission: string }>> = {
  batch: { name: "batch", path: "/stock/batches", permission: "stock:read" },
  customer: { name: "customer", path: "/customers", permission: "customers:read" },
  grievance: { name: "complaint", path: "/complaints", permission: "complaints:read" },
  lead: { name: "lead", path: "/leads", permission: "leads:read" },
  order: { name: "order", path: "/orders", permission: "orders:read" },
  organisation: { name: "business account", path: "/organisations", permission: "organisations:read" },
  page: { name: "page", path: "/content", permission: "cms:read" },
  price_list: { name: "price list", path: "/pricing", permission: "pricing:read" },
  product: { name: "product", path: "/products", permission: "products:read" },
  quote: { name: "quote", path: "/quotes", permission: "quotes:read" },
  return: { name: "return", path: "/returns", permission: "returns:read" },
  staff: { name: "employee", path: "/employees", permission: "employees:read" },
};
export function recordLink({ action, entity }: Pick<Entry, "action" | "entity">, permissions: string[]): { href: string; label: string } | null {
  const page = PAGES[entity.type];
  if (!page || !entity.id || action.endsWith(".deleted") || !permissions.includes(page.permission)) return null;
  return { href: `${page.path}/${entity.id}`, label: `Open ${page.name}` };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isChange = (value: unknown): value is { from: unknown; to: unknown } => isObject(value) && Object.keys(value).length === 2 && "from" in value && "to" in value;
/** "amountPaise" becomes "Amount". */
const nameOf = (field: string) => words(field.replace(/(?<=[a-z])(Paise|BasisPoints)$/, "").replace(/([a-z])([A-Z])/g, "$1_$2"));

function valueOf(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "nothing";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return field.endsWith("Paise") ? formatPaise(value) : field.endsWith("BasisPoints") ? formatRate(value) : String(value);
  if (Array.isArray(value)) return value.length ? value.map((item) => valueOf(field, item)).join(", ") : "nothing";
  if (isObject(value)) return Object.entries(value).map(([key, item]) => `${nameOf(key)} ${valueOf(key, item)}`).join("; ");
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(text)) return formatDateTime(text);
  // INFO_REQUESTED is a word of ours, SAVE is a code that people type.
  return /^[A-Z]+(_[A-Z]+)*$/.test(text) && field !== "coupon" && field !== "reference" ? words(text) : text;
}

/** What was saved with an entry, one line for each field. */
export function changeLines(changes: Entry["changes"]): string[] {
  if (!changes) return [];
  if (isChange(changes)) return [`Changed from ${valueOf("", changes.from)} to ${valueOf("", changes.to)}`];
  return Object.entries(changes).map(([field, value]) =>
    isChange(value) ? `${nameOf(field)}: ${valueOf(field, value.from)} changed to ${valueOf(field, value.to)}` : `${nameOf(field)}: ${valueOf(field, value)}`,
  );
}

/** The first day of the longest period the API accepts, in India. */
export const aYearAgo = () => new Date(Date.now() + 330 * 60_000 - 365 * 86_400_000).toISOString().slice(0, 10);
