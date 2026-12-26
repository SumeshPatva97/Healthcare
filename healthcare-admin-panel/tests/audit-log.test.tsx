import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, session } = vi.hoisted(() => ({ api: { GET: vi.fn() }, session: { role: "superadmin", permissions: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api, load: async (request: Promise<{ data?: unknown }>) => (await request).data ?? null }));

import { changeLines, happened, recordLink } from "@/app/(app)/audit-log/labels";
import AuditLogPage from "@/app/(app)/audit-log/page";
import PrivacyRequestsPage from "@/app/(app)/privacy-requests/page";

const ID = "11111111-2222-4333-8444-555555555555";
const entry = {
  id: "9", at: "2026-12-31T19:00:00.000Z", actor: { type: "STAFF", id: ID, name: "Meera" }, action: "order.dispatched", entity: { type: "order", id: ID },
  changes: { status: { from: "CONFIRMED", to: "DISPATCHED" } }, requestId: "request-1", ip: "203.0.113.9", userAgent: "Firefox",
};
const ok = (data: object) => ({ data, response: new Response(null, { status: 200 }) });
const listOf = (rows: object[], meta: object = {}) => ok({ data: rows, meta: { page: 1, pageSize: 20, total: rows.length, more: false, ...meta } });

async function open(answer: object, query: Record<string, string> = {}, permissions = ["audit:read", "orders:read"], role = "superadmin") {
  Object.assign(session, { permissions, role });
  api.GET.mockImplementation(async (path: string) => (path.endsWith("/employees") ? ok({ data: [{ id: ID, name: "Meera" }] }) : answer));
  return render(await AuditLogPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }));
}
const asked = () => api.GET.mock.calls[0]?.[1].params.query as Record<string, unknown>;

beforeEach(() => vi.resetAllMocks());

describe("audit log", () => {
  it("tells who did what, when in India and to which record", async () => {
    await open(listOf([entry]));
    const line = within(screen.getByText("Order dispatched").closest("li")!);
    expect(line.getByText("Order dispatched")).toBeInTheDocument();
    expect(line.getByText("Meera")).toBeInTheDocument();
    expect(line.getByText(/1 Jan 2027/)).toHaveTextContent("12:30");
    expect(line.getByRole("link", { name: "Open order" })).toHaveAttribute("href", `/orders/${ID}`);
    expect(line.getByText("Status: Confirmed changed to Dispatched").closest("details")).not.toHaveAttribute("open");
    expect(line.getByText("203.0.113.9")).toBeInTheDocument();
  });

  it("passes on filters it knows and ignores the rest", async () => {
    await open(listOf([entry], { total: 60 }), { area: "order", employee: "nonsense", entityId: ID, from: "2026-12-01", to: "soon", actorType: "ROBOT", page: "2" });
    expect(asked()).toEqual({ page: 2, area: "order", employee: undefined, entityId: ID, from: "2026-12-01", to: undefined, actorType: undefined, action: undefined });
    expect(screen.getByLabelText("Area")).toHaveValue("order");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", `?from=2026-12-01&area=order&entityId=${ID}&page=2`);
  });

  it("explains a wrong period and keeps the filters", async () => {
    await open({ error: { error: { fields: [{ path: "to", message: "Choose a period of up to one year." }] } }, response: new Response(null, { status: 400 }) }, { from: "2020-01-01" });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a period of up to one year.");
    expect(screen.getByLabelText("From")).toHaveValue("2020-01-01");
  });

  it("says when there are more entries than it lists", async () => {
    await open(listOf([entry], { total: 10_000, more: true }));
    expect(screen.getByText(/^More than 10,000 entries/)).toBeInTheDocument();
  });

  it("offers the download of the same entries only to those who may have it", async () => {
    const { unmount } = await open(listOf([entry]), { area: "order" });
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    unmount();
    await open(listOf([entry]), { area: "order" }, ["audit:read", "audit:export"]);
    const form = screen.getByRole("button", { name: "Download" }).closest("form")!;
    expect(form).toHaveAttribute("action", "/audit-log/export");
    expect(Object.fromEntries(new FormData(form))).toEqual({ area: "order", format: "xlsx" });
  });

  it("links a record only for those who may open it, and never one that was deleted", () => {
    expect(recordLink({ ...entry }, ["orders:read"])?.href).toBe(`/orders/${ID}`);
    expect(recordLink({ ...entry }, [])).toBeNull();
    expect(recordLink({ action: "lead.deleted", entity: { type: "lead", id: ID } }, ["leads:read"])).toBeNull();
    expect(recordLink({ action: "refund.paid", entity: { type: "refund", id: ID } }, ["refunds:read"])).toBeNull();
  });

  it("puts actions and changes into words", () => {
    expect(["staff.two_factor_failed", "privacy_request.completed", "list.exported", "refund.self_approved", "new_module.something_done"].map(happened)).toEqual([
      "Employee two-factor failed", "Data request completed", "List downloaded", "Refund approved by the person who asked for it", "New module something done",
    ]);
    expect(changeLines({ amountPaise: 49_950, note: null, booked: true, modules: { from: [], to: ["orders", "stock"] }, coupon: "SAVE", MARKETING_EMAIL: false })).toEqual([
      "Amount: ₹499.50", "Note: nothing", "Booked: yes", "Modules: nothing changed to orders, stock", "Coupon: SAVE", "Marketing email: no",
    ]);
    // A renamed price list is saved as the change itself, a download has a period.
    expect(changeLines({ from: "Old", to: "New" })).toEqual(["Changed from Old to New"]);
    expect(changeLines({ from: "2026-12-01", to: "2026-12-31", rows: 3 })).toEqual(["From: 2026-12-01", "To: 2026-12-31", "Rows: 3"]);
    expect(changeLines(null)).toEqual([]);
  });
});

it("offers the copy of someone's data only for an open request for a copy", async () => {
  const request = { id: "p1", type: "ACCESS", status: "OPEN", details: null, resolution: null, customer: { name: "Asha", email: "a@shop.test" }, createdAt: entry.at, dueAt: entry.at };
  api.GET.mockResolvedValue(listOf([request, { ...request, id: "p2", type: "DELETION" }, { ...request, id: "p3", status: "COMPLETED" }]));
  render(await PrivacyRequestsPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }));
  expect(screen.getAllByRole("link", { name: /Download the copy/ }).map((link) => link.getAttribute("href"))).toEqual(["/privacy-requests/p1/copy"]);
});
