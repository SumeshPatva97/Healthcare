import type { Tone } from "@/components/ui/badge";

export const roles = { superadmin: "Superadmin", admin: "Admin", manager: "Manager", staff: "Staff" } as const;
export type RoleKey = keyof typeof roles;

export const employeeStatus = {
  INVITED: { label: "Invited", tone: "warning" },
  ACTIVE: { label: "Active", tone: "success" },
  DISABLED: { label: "Disabled", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const businessStatus = {
  SUBMITTED: { label: "Waiting for review", tone: "warning" },
  INFO_REQUESTED: { label: "Information requested", tone: "neutral" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const requestStatus = {
  OPEN: { label: "Open", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const productStatus = {
  DRAFT: { label: "Draft", tone: "neutral" },
  IN_REVIEW: { label: "In review", tone: "warning" },
  PUBLISHED: { label: "On sale", tone: "success" },
  ARCHIVED: { label: "Archived", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const batchState = {
  YES: { label: "On sale", tone: "success" },
  BLOCKED: { label: "Blocked", tone: "warning" },
  RECALLED: { label: "Recalled", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "danger" },
  SHELF_LIFE: { label: "Too close to expiry", tone: "warning" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const pageStatus = {
  DRAFT: { label: "Not published", tone: "neutral" },
  SCHEDULED: { label: "Scheduled", tone: "warning" },
  PUBLISHED: { label: "Published", tone: "success" },
  ARCHIVED: { label: "Archived", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const orderStatus = {
  PENDING: { label: "Waiting to be confirmed", tone: "warning" },
  CONFIRMED: { label: "To dispatch", tone: "herbal" },
  DISPATCHED: { label: "Dispatched", tone: "neutral" },
  DELIVERED: { label: "Delivered", tone: "success" },
  UNDELIVERED: { label: "Came back undelivered", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  EXPIRED: { label: "Not paid in time", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const paymentMethod = { ONLINE: "Online", COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer" } as const;

export const transferStatus = {
  SUBMITTED: { label: "Waiting", tone: "warning" },
  CONFIRMED: { label: "Received", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const refundStatus = {
  REQUESTED: { label: "Waiting for approval", tone: "warning" },
  APPROVED: { label: "Approved, not paid yet", tone: "herbal" },
  COMPLETED: { label: "Paid back", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const leadStatus = {
  NEW: { label: "New", tone: "warning" },
  CONTACTED: { label: "Contacted", tone: "neutral" },
  INTERESTED: { label: "Interested", tone: "herbal" },
  FOLLOW_UP: { label: "Follow up", tone: "neutral" },
  QUALIFIED: { label: "Qualified", tone: "herbal" },
  CONVERTED: { label: "Converted", tone: "success" },
  LOST: { label: "Lost", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const leadSource = {
  CONTACT_FORM: "Contact form",
  PRODUCT_FORM: "Product question",
  FEEDBACK_FORM: "Feedback form",
  BUSINESS_APPLICATION: "Business application",
  NEWSLETTER: "Newsletter sign-up",
  PHONE: "Phone call",
  WALK_IN: "Walk-in",
  REFERRAL: "Referral",
  EVENT: "Event",
  OTHER: "Other",
} as const;

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const formatPaise = (paise: number) => rupees.format(paise / 100);
/** For a text box: 49950 becomes "499.50". */
export const paiseText = (paise: number | null | undefined) => (paise == null ? "" : paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));
/** 1800 becomes "18%". */
export const formatRate = (basisPoints: number) => `${basisPoints / 100}%`;
/** For a date and time box, in Indian time. */
export const timeText = (value: string | null | undefined) => (value ? new Date(new Date(value).getTime() + 330 * 60_000).toISOString().slice(0, 16) : "");

/** Turns a code such as GST_CERTIFICATE into words. */
export function words(code: string): string {
  const text = code.toLowerCase().replaceAll("_", " ").replace(/\b(gst|fssai|ayush)\b/, (name) => name.toUpperCase());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const dateTimeFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
export const formatDateTime = (value: string) => dateTimeFormat.format(new Date(value));
export const formatDate = (value: string) => dateFormat.format(new Date(value));
