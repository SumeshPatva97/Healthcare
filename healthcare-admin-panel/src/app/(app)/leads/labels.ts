import type { components } from "@/lib/api/schema";
import { formatDateTime, leadSource, leadStatus } from "@/lib/labels";

type Activity = components["schemas"]["Lead"]["activities"][number];

/** The reminder in words, so that being late is not shown by colour alone. */
export function reminder(at: string | null): { overdue: boolean; text: string } | null {
  if (!at) return null;
  const overdue = new Date(at).getTime() <= Date.now();
  return { overdue, text: `${overdue ? "Overdue: was due" : "Due"} ${formatDateTime(at)}` };
}

const DID: Partial<Record<string, string>> = {
  CONTACT_FORM: "wrote through the contact form",
  PRODUCT_FORM: "asked about a product",
  FEEDBACK_FORM: "sent feedback",
  BUSINESS_APPLICATION: "applied for a business account",
  NEWSLETTER: "signed up for the newsletter",
};
const FIELDS: Record<string, string> = { name: "Name", email: "Email", phone: "Phone", company: "Company", product: "Product" };

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const status = (value: unknown) => leadStatus[value as keyof typeof leadStatus]?.label ?? "another status";
const time = (value: unknown) => (text(value) ? ` for ${formatDateTime(value as string)}` : "");

/** What the person did themselves, in contrast to what staff did. */
export const fromPerson = ({ type, by }: Pick<Activity, "type" | "by">) => !by && (type === "CREATED" || type === "MESSAGE");

/** One line of the history in plain words. */
export function happened({ type, by, data }: Pick<Activity, "type" | "by" | "data">): string {
  const who = by ?? "The system";
  switch (type) {
    case "CREATED":
    case "MESSAGE":
      return by ? `${by} added this lead (${leadSource[data?.source as keyof typeof leadSource] ?? "Other"})` : `${text(data?.name) ?? "The person"} ${DID[String(data?.source)] ?? "wrote to us"}`;
    case "EDITED":
      return `${who} changed the details`;
    case "NOTE":
      return `${who} wrote a note`;
    case "STATUS":
      return `${who} changed the status from ${status(data?.from)} to ${status(data?.to)}`;
    case "ASSIGNED":
      return text(data?.to) ? `${who} assigned this lead to ${text(data?.to)}` : `${who} removed the assignment`;
    case "REMINDER_SET":
      return `${who} set a reminder${time(data?.at)}`;
    case "REMINDER_DONE":
      return `${who} finished the reminder${time(data?.at)}`;
    case "CONVERTED":
      return `${who} converted this lead`;
  }
}

/** Below the line: what an edit changed, or contact details the person typed that differ from those saved on the lead. */
export function particulars({ type, data }: Pick<Activity, "type" | "data">, lead: { name: string; email: string | null; phone: string | null }): string[] {
  if (!data) return [];
  if (type === "EDITED") {
    return Object.entries(data).flatMap(([field, change]) => {
      const { from, to } = (change ?? {}) as { from?: unknown; to?: unknown };
      return FIELDS[field] ? [`${FIELDS[field]}: ${text(from) ?? "nothing"} changed to ${text(to) ?? "nothing"}`] : [];
    });
  }
  if (type !== "CREATED" && type !== "MESSAGE") return [];
  return [
    ...(["name", "email", "phone"] as const).flatMap((field) => (text(data[field]) && data[field] !== lead[field] ? [`${FIELDS[field]} given: ${text(data[field])}`] : [])),
    ...(text(data.product) ? [`About ${text(data.product)}`] : []),
  ];
}
