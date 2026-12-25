import { render, screen } from "@testing-library/react";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { DataTable } from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { getSystemStatus } from "@/lib/api/system-status";

let server: Server | undefined;
afterEach(() => void server?.close());

async function serve(status: number, body: string): Promise<string> {
  server = createServer((_req, res) => res.writeHead(status, { "Content-Type": "application/json" }).end(body));
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("system status", () => {
  it("shows which service failed when the API is not ready", async () => {
    const url = await serve(503, JSON.stringify({ status: "down", checks: { database: "down", redis: "up" } }));
    expect(await getSystemStatus(url)).toEqual({ api: "up", database: "down", redis: "up" });
  });

  it("reports an unreachable API without failing", async () => {
    expect(await getSystemStatus("http://127.0.0.1:1")).toEqual({ api: "down", database: "unknown", redis: "unknown" });
  });

  it("does not trust an unexpected answer", async () => {
    const url = await serve(502, JSON.stringify({ message: "Bad gateway" }));
    expect((await getSystemStatus(url)).api).toBe("down");
  });
});

describe("DataTable", () => {
  const columns = [{ header: "Name", cell: (row: { name: string }) => row.name }];

  it("explains an empty list", () => {
    render(<DataTable caption="Orders" columns={columns} rows={[]} rowKey={(row) => row.name} empty="No orders yet." />);
    expect(screen.getByText("No orders yet.")).toBeInTheDocument();
  });

  it("names the table for screen readers", () => {
    render(<DataTable caption="Orders" columns={columns} rows={[{ name: "A" }]} rowKey={(row) => row.name} empty="" />);
    expect(screen.getByRole("table", { name: "Orders" })).toBeInTheDocument();
  });
});

describe("Field", () => {
  it("connects the label and error to the input", () => {
    render(<Field label="Email" required error="Enter a valid email address." />);
    const input = screen.getByLabelText("Email");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Enter a valid email address.");
  });
});
