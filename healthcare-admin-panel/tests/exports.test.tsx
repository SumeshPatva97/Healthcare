import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/(app)/exports/[list]/route";
import { ListExport } from "@/components/export-form";
import type { Session } from "@/lib/session";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/api/server", () => ({ API_URL: "http://api.test", apiHeaders: async () => ({}) }));
const fetched = vi.fn<typeof fetch>();
beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
});

const session = (...permissions: string[]) => ({ permissions }) as unknown as Session;
const form = (container: HTMLElement) => container.querySelector("form")!;

it("offers a file only to those who may export that list", () => {
  const { container } = render(<ListExport list="orders" session={session("orders:read", "quotes:export")} />);
  expect(container).toBeEmptyDOMElement();
});

it("asks for a period, starting with this month in India", () => {
  // Already 1 January in India.
  vi.useFakeTimers({ now: new Date("2026-12-31T19:00:00Z") });
  const { container } = render(<ListExport list="orders" session={session("orders:export")} />);
  vi.useRealTimers();
  expect(form(container)).toHaveAttribute("action", "/exports/orders");
  expect(Object.fromEntries(new FormData(form(container)))).toEqual({ from: "2027-01-01", to: "2027-01-01", format: "xlsx" });
});

it("has no dates for a list of what exists now", () => {
  const { container } = render(<ListExport list="stock" session={session("stock:export")} />);
  expect(Object.fromEntries(new FormData(form(container)))).toEqual({ format: "xlsx" });
  expect(screen.queryByLabelText("From")).toBeNull();
});

const open = (list: string) => GET(new Request("http://admin.test/exports/x?from=2026-12-01&to=2026-12-31&format=csv"), { params: Promise.resolve({ list }) });

it("passes the file on, or says in words why there is none", async () => {
  fetched.mockResolvedValueOnce(new Response("a,b", { headers: { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="x.csv"' } }));
  const file = await open("orders");
  expect(String(fetched.mock.calls[0]![0])).toBe("http://api.test/v1/admin/exports/orders?from=2026-12-01&to=2026-12-31&format=csv");
  expect([await file.text(), file.headers.get("Content-Disposition")]).toEqual(["a,b", 'attachment; filename="x.csv"']);

  fetched.mockResolvedValueOnce(Response.json({ error: { message: "Choose a shorter period." } }, { status: 409 }));
  const refused = await open("orders");
  expect([refused.status, await refused.text()]).toEqual([409, "Choose a shorter period."]);
});

it("cannot be led to another address of the API", async () => {
  for (const list of ["..", "../staff", "orders/x"]) await expect(open(list)).rejects.toThrow("not found");
  expect(fetched).not.toHaveBeenCalled();
});
