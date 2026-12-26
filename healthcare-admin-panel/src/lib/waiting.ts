import "server-only";
import { api } from "./api/server";
import type { Session } from "./session";

type Answer = Promise<{ data?: { meta: { total: number } } }>;
const pageSize = 1;

/** What waits for staff. Every number is the total of the list behind the link. */
const LISTS: { label: string; href: string; permission: string; count: () => Answer }[] = [
  { label: "Orders to dispatch", href: "/orders?status=CONFIRMED", permission: "orders:read", count: () => api.GET("/v1/admin/orders", { params: { query: { pageSize, status: "CONFIRMED" } } }) },
  { label: "Orders needing attention", href: "/orders?attention=true", permission: "orders:read", count: () => api.GET("/v1/admin/orders", { params: { query: { pageSize, attention: "true" } } }) },
  { label: "Bank transfers to check", href: "/bank-transfers?status=SUBMITTED", permission: "bank_transfers:read", count: () => api.GET("/v1/admin/bank-transfers", { params: { query: { pageSize, status: "SUBMITTED" } } }) },
  { label: "Refunds to approve", href: "/refunds?status=REQUESTED", permission: "refunds:read", count: () => api.GET("/v1/admin/refunds", { params: { query: { pageSize, status: "REQUESTED" } } }) },
  { label: "Refunds that could not be sent", href: "/refunds?stuck=true", permission: "refunds:read", count: () => api.GET("/v1/admin/refunds", { params: { query: { pageSize, stuck: "true" } } }) },
  { label: "Returns to decide", href: "/returns?status=REQUESTED", permission: "returns:read", count: () => api.GET("/v1/admin/returns", { params: { query: { pageSize, status: "REQUESTED" } } }) },
  { label: "Open complaints", href: "/complaints?status=OPEN", permission: "complaints:read", count: () => api.GET("/v1/admin/grievances", { params: { query: { pageSize, status: "OPEN" } } }) },
  { label: "Leads waiting for an answer", href: "/leads?waiting=true", permission: "leads:read", count: () => api.GET("/v1/admin/leads", { params: { query: { pageSize, waiting: "true" } } }) },
  { label: "Follow-ups due", href: "/leads?followUp=due", permission: "leads:read", count: () => api.GET("/v1/admin/leads", { params: { query: { pageSize, followUp: "due" } } }) },
];

/** Leaves out what the person may not read, and any list that does not answer. */
export async function waitingFor({ permissions }: Session) {
  const rows = await Promise.all(
    LISTS.filter(({ permission }) => permissions.includes(permission)).map(async ({ label, href, count }) => ({ label, href, total: await count().then(({ data }) => data?.meta.total, () => undefined) })),
  );
  return rows.flatMap(({ total, ...row }) => (total === undefined ? [] : [{ ...row, total }]));
}
