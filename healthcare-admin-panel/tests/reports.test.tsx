import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReportPage from "@/app/(app)/reports/[report]/page";
import { quickPeriods } from "@/app/(app)/reports/periods";
import { axisTicks, BarChart } from "@/components/ui/bar-chart";

const { GET, session } = vi.hoisted(() => ({ GET: vi.fn(), session: { permissions: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not found"); }) }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api: { GET }, load: async (request: Promise<{ data?: unknown }>) => (await request).data ?? null }));
beforeEach(() => void GET.mockReset());

describe("bar chart", () => {
  const points = [{ label: "2026-12-01", value: 500_00 }, { label: "2026-12-02", value: 0 }, { label: "2026-12-03", value: -250_00 }];

  it("draws days below zero downwards from the zero line", () => {
    const { container } = render(<BarChart title="Net sales" unit="money" points={points} />);
    // From -₹400 to ₹600: zero lies at 60% from the top.
    const bars = [...container.querySelectorAll("rect.fill-accent")].map((bar) => [bar.getAttribute("y"), bar.getAttribute("height")]);
    expect(bars).toEqual([["10%", "50%"], ["60%", "0%"], ["60%", "25%"]]);
  });

  it("gives the numbers in words and in a table", () => {
    const { container } = render(<BarChart title="Net sales" unit="money" points={points} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Net sales. Highest, 1 Dec: ₹500. Lowest, 3 Dec: -₹250.");
    expect(within(container.querySelector("table")!).getAllByRole("row", { hidden: true }).map(({ textContent }) => textContent)).toEqual(["DayValue", "1 Dec₹500", "2 Dec₹0", "3 Dec-₹250"]);
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("says so when there is nothing to draw", () => {
    render(<BarChart title="Orders" unit="number" points={[{ label: "2026-12", value: 0 }]} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Nothing to show for this period.")).toBeInTheDocument();
  });

  it("uses round steps that hold every value, and no part of a unit", () => {
    expect(axisTicks([3], "number")).toEqual([0, 1, 2, 3]);
    expect(axisTicks([1], "number")).toEqual([0, 1]);
    expect(axisTicks([87], "number")).toEqual([0, 50, 100]);
    expect(axisTicks([-7], "number")).toEqual([-8, -6, -4, -2, 0]);
    expect(axisTicks([50], "money")).toEqual([0, 100]);
  });
});

it("quick periods follow the date in India and the financial year from April", () => {
  // 1 April 2027, 00:30 in India. In UTC it is still March.
  expect(quickPeriods("sales", new Date("2027-03-31T19:00:00Z")).map(({ from, to }) => [from, to])).toEqual([
    ["2027-04-01", "2027-04-01"], ["2027-03-01", "2027-03-31"], ["2027-03-03", "2027-04-01"], ["2027-04-01", "2027-04-01"],
  ]);
  expect(quickPeriods("sales", new Date("2027-01-15T06:00:00Z")).map(({ from, to }) => [from, to]).slice(1)).toEqual([["2026-12-01", "2026-12-31"], ["2026-12-17", "2027-01-15"], ["2026-04-01", "2027-01-15"]]);
  expect(quickPeriods("near-expiry", new Date("2027-01-15T06:00:00Z"))[0]).toMatchObject({ from: "2027-01-15", to: "2027-02-14" });
});

describe("report page", () => {
  const report = {
    report: "sales", title: "Sales", explanation: "Invoices minus credit notes.", from: "2026-12-01", to: "2026-12-02",
    figures: [{ label: "Net sales", value: -1250, unit: "money" }, { label: "Share", value: 1250, unit: "percent" }],
    chart: null,
    tables: [{ title: "Best-selling products", columns: [{ label: "Product", type: "text" }, { label: "Units", type: "number" }, { label: "Expires on", type: "text" }], rows: [["Balm", 1500, "2027-01-31"], ["Delivery charges", null, null]] }],
  };
  const show = async (permissions: string[], answer: object, query = {}) => {
    session.permissions = permissions;
    GET.mockResolvedValue(answer);
    return render(await ReportPage({ params: Promise.resolve({ report: "sales" }), searchParams: Promise.resolve(query) }));
  };
  const ok = { data: report, response: { status: 200 } };

  it("shows each kind of value in its own form", async () => {
    await show(["reports:read"], ok);
    expect(screen.getByText("-₹12.50")).toBeInTheDocument();
    expect(screen.getByText("12.5%")).toBeInTheDocument();
    expect(screen.getAllByRole<HTMLTableRowElement>("row").map(({ cells }) => [...cells].map(({ textContent }) => textContent))).toEqual([
      ["Product", "Units", "Expires on"], ["Balm", "1,500", "31 Jan 2027"], ["Delivery charges", "–", "–"],
    ]);
  });

  it("offers downloads of the dates shown, only to people who may export", async () => {
    const { container, unmount } = await show(["reports:read", "reports:export"], ok);
    const form = screen.getByRole("button", { name: "Download Excel" }).closest("form")!;
    expect(form).toHaveAttribute("action", "/reports/sales/export");
    expect(Object.fromEntries(new FormData(form))).toEqual({ from: "2026-12-01", to: "2026-12-02" });
    expect(container.querySelectorAll("button[name=format]")).toHaveLength(2);
    unmount();
    await show(["reports:read"], ok);
    expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();
  });

  it("keeps the dates when another report is opened, except for expiry", async () => {
    await show(["reports:read"], ok, { from: "2026-12-01", to: "2026-12-02" });
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/reports/orders?from=2026-12-01&to=2026-12-02");
    expect(screen.getByRole("link", { name: "Near expiry" })).toHaveAttribute("href", "/reports/near-expiry");
    expect(screen.getByRole("link", { name: "Sales" })).toHaveAttribute("aria-current", "page");
  });

  it("explains a period the API refuses, and keeps the form", async () => {
    await show(["reports:read"], { error: { error: { fields: [{ path: "to", message: "Choose a period of up to one year." }] } }, response: { status: 400 } }, { from: "2020-01-01", to: "2026-12-02" });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a period of up to one year.");
    expect(screen.getByLabelText("From")).toHaveValue("2020-01-01");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
