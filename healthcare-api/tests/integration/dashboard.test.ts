import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";
import { SHIP_TO } from "./support/orders.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const lead = (assignedStaffId: bigint, days: number) => db.lead.create({ data: { source: "PHONE", name: "Asha", email: `${randomUUID()}@shop.test`, assignedStaffId, createdAt: ago(days) } });

async function order(assignedStaffId: bigint, days: number, { confirmed = true, invoicedPaise = 0 } = {}) {
  const at = ago(days);
  const number = randomUUID().slice(0, 16);
  await db.order.create({
    data: {
      addresses: SHIP_TO,
      number, assignedStaffId, status: "DISPATCHED", paymentMethod: "COD", email: "a@shop.test", phone: "+919876543210", placeOfSupply: "27", taxIncluded: true,
      subtotalPaise: 1000, taxPaise: 0, totalPaise: 1000, reservationRef: number, createdAt: at, confirmedAt: confirmed ? at : null,
      // DATE columns hold the day in India.
      ...(invoicedPaise && { invoice: { create: { number, issuedOn: new Date(new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10)), seller: {}, buyer: { name: SHIP_TO.create.name, gstin: null, billing: SHIP_TO.create, shipping: SHIP_TO.create }, placeOfSupply: "27", interState: false, taxablePaise: invoicedPaise, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalPaise: invoicedPaise } } }),
    },
  });
}

describe("dashboard", () => {
  it("counts only the employee's own records, for today, the last 30 days and the 30 before", async () => {
    const [staff, other] = [await h.createStaff({ role: "staff", modules: ["dashboard", "orders", "leads", "invoices"] }), await h.createStaff({ role: "staff", modules: ["leads"] })];
    await Promise.all([lead(staff.id, 0), lead(staff.id, 29), lead(staff.id, 30), lead(staff.id, 59), lead(staff.id, 60), lead(other.id, 0)]);
    await Promise.all([order(staff.id, 0, { invoicedPaise: 50_000 }), order(staff.id, 0, { confirmed: false }), order(staff.id, 5, { invoicedPaise: 20_000 }), order(staff.id, 40, { invoicedPaise: 30_000 }), order(other.id, 0, { invoicedPaise: 99_000 })]);
    const { status, body } = await staff.client.get("/v1/admin/dashboard");
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.figures).toEqual([
      { label: "Net sales", unit: "money", today: 50_000, recent: 70_000, before: 30_000 },
      { label: "Confirmed orders", unit: "number", today: 1, recent: 2, before: 1 },
      { label: "New leads", unit: "number", today: 1, recent: 2, before: 2 },
    ]);
    expect(body.sales.points).toHaveLength(30);
    expect(body.sales.points.at(-1).value).toBe(50_000);
  });

  it("leaves out what the employee may not open", async () => {
    const [leadsOnly, admin] = [await h.createStaff({ role: "staff", modules: ["dashboard", "leads"] }), await h.createStaff({ role: "admin" })];
    const { body } = await leadsOnly.client.get("/v1/admin/dashboard");
    expect(body.figures.map(({ label }: { label: string }) => label)).toEqual(["New leads"]);
    expect(body.sales).toBeNull();
    expect((await admin.client.get("/v1/admin/dashboard")).body.figures.map(({ label }: { label: string }) => label)).toEqual(["Net sales", "Confirmed orders", "New leads", "New customers"]);
    expect((await (await h.createStaff({ role: "staff", modules: ["leads"] })).client.get("/v1/admin/dashboard")).status).toBe(403);
  });
});
