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

/** Turns a code such as GST_CERTIFICATE into words. */
export function words(code: string): string {
  const text = code.toLowerCase().replaceAll("_", " ").replace(/\bgst\b/, "GST");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const dateTimeFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
export const formatDateTime = (value: string) => dateTimeFormat.format(new Date(value));
export const formatDate = (value: string) => dateFormat.format(new Date(value));
