import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerPage from "@/app/(app)/customers/[id]/page";

const { GET, session } = vi.hoisted(() => ({ GET: vi.fn(), session: { permissions: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api: { GET }, load: async (request: Promise<unknown>) => request }));
beforeEach(() => vi.resetAllMocks());

const createdAt = "2026-12-03T10:00:00.000Z";
const order = { id: "o1", number: "HE-1", status: "DELIVERED", totalPaise: 50000, createdAt };

describe("customer page", () => {
  const show = async (permissions: string[], extra: object = {}) => {
    session.permissions = permissions;
    GET.mockResolvedValue({
      id: "c1", name: "Asha", email: "a@shop.test", phone: "+919812345678", status: "ACTIVE", business: null, createdAt, emailVerified: true, phoneVerified: false, lastLoginAt: null,
      businesses: null, orders: null, orderCount: null, spentPaise: null, leads: null, complaints: null, ...extra,
    });
    return render(await CustomerPage({ params: Promise.resolve({ id: "c1" }), searchParams: Promise.resolve({}) }));
  };
  const headings = () => screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent);

  it("leaves out the parts this employee may not open", async () => {
    const { unmount } = await show(["customers:read"]);
    expect(headings()).toEqual(["Details"]);
    expect(screen.queryByText("Paid, minus refunds")).toBeNull();
    expect(screen.getByRole("link", { name: "+919812345678" }).closest("dd")).toHaveTextContent("(not confirmed)");
    unmount();
    await show(["customers:read"], { orders: [order], orderCount: 25, spentPaise: 0, complaints: [] });
    expect(headings()).toEqual(["Details", "Orders", "Complaints"]);
    expect(screen.getByRole("link", { name: "HE-1" })).toHaveAttribute("href", "/orders/o1");
    expect(screen.getByText("The newest 1 of 25 orders.")).toBeInTheDocument();
    expect(screen.getByText("₹0")).toBeInTheDocument();
  });

  it("asks for a reason before blocking, and offers unblocking only to a blocked customer", async () => {
    const { unmount } = await show(["customers:read", "customers:update"]);
    const reason = screen.getByLabelText(/^Reason/);
    expect(reason).toBeRequired();
    expect(reason.closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("button", { name: "Unblock customer" })).toBeNull();
    unmount();
    await show(["customers:read", "customers:update"], { status: "DISABLED" });
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unblock customer" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Reason/)).toBeNull();
  });
});
