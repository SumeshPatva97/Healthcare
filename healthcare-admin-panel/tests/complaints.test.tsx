import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ComplaintPage from "@/app/(app)/complaints/[id]/page";
import { deadline } from "@/app/(app)/complaints/labels";
import MessageTextPage from "@/app/(app)/messages/[key]/page";

const { GET, session } = vi.hoisted(() => ({ GET: vi.fn(), session: { permissions: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api: { GET }, load: async (request: Promise<unknown>) => request }));
beforeEach(() => vi.resetAllMocks());

const times = { acknowledgeBy: "2026-12-03T10:00:00.000Z", resolveBy: "2027-01-01T10:00:00.000Z", acknowledgedAt: null, resolvedAt: null };

it("says in words which deadline comes next or was missed", () => {
  expect(deadline({ ...times, status: "OPEN", overdue: null })).toMatch(/^Answer by 3 Dec/);
  expect(deadline({ ...times, status: "OPEN", overdue: "ANSWER" })).toMatch(/^Overdue: had to be answered by 3 Dec/);
  expect(deadline({ ...times, status: "ACKNOWLEDGED", acknowledgedAt: times.acknowledgeBy, overdue: null })).toMatch(/^Settle by 1 Jan/);
  expect(deadline({ ...times, status: "ACKNOWLEDGED", acknowledgedAt: times.acknowledgeBy, overdue: "SETTLE" })).toMatch(/^Overdue: had to be settled by 1 Jan/);
  expect(deadline({ ...times, status: "RESOLVED", resolvedAt: times.acknowledgeBy, overdue: null })).toMatch(/^Settled 3 Dec/);
});

describe("complaint page", () => {
  const show = async (permissions: string[]) => {
    session.permissions = permissions;
    GET.mockResolvedValue({
      ...times, id: "c1", number: "HC-1", category: "ORDER", status: "OPEN", subject: "Late", name: "Asha", email: "a@shop.test", phone: null, registered: false, overdue: null, assignee: null, createdAt: times.acknowledgeBy,
      order: { id: "o1", number: "HE-1" }, messages: [{ staff: "Ravi", internal: true, body: "Check this", createdAt: times.acknowledgeBy }],
    });
    return render(await ComplaintPage({ params: Promise.resolve({ id: "c1" }), searchParams: Promise.resolve({}) }));
  };

  it("marks internal notes, and hides what the employee may not do", async () => {
    const { unmount } = await show(["complaints:read"]);
    expect(screen.getByText("Check this").closest("li")).toHaveTextContent("Internal note");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: "HE-1" })).toBeNull();
    unmount();
    await show(["complaints:read", "complaints:update", "orders:read"]);
    expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Send answer", "Save note", "Settle complaint"]);
    expect(screen.getByRole("link", { name: "HE-1" })).toHaveAttribute("href", "/orders/o1");
  });
});

it("shows message texts without a form to those who may only read", async () => {
  session.permissions = ["notifications:read"];
  const text = { subject: "Hello {{number}}", body: "Text" };
  GET.mockResolvedValue({ data: [{ key: "order.confirmed", label: "Order confirmed", placeholders: [{ name: "number", description: "Number" }], texts: [{ ...text, channel: "EMAIL", enabled: false, dltTemplateId: null, changed: true, default: text }] }] });
  render(await MessageTextPage({ params: Promise.resolve({ key: "order.confirmed" }), searchParams: Promise.resolve({}) }));
  expect(screen.getByText("{{number}}")).toBeInTheDocument();
  expect(screen.getByText("Switched off")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});
