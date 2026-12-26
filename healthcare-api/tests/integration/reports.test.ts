import { strFromU8, unzipSync } from "fflate";
import mariadb from "mariadb";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendRefund } from "../../src/modules/payments/refunds.js";
import { readPeriod } from "../../src/modules/reports/report.js";
import { netSales } from "../../src/modules/reports/sales.js";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { createHarness } from "./support/harness.js";
import { BENGALURU, deliveredOrder, paidOrder, placeOrder, send, setCompany } from "./support/orders.js";
import { testDatabaseUrls } from "./support/test-env.js";

// Other test files share this database and work with today's date. Everything here happens in June 2024.
const JUNE = "from=2024-06-01&to=2024-06-30";
const shop = createHarness();
const { db } = shop;
type Staff = Awaited<ReturnType<typeof shop.createStaff>>;
type Product = Awaited<ReturnType<typeof product>>;
type Report = {
  from: string; to: string;
  figures: { label: string; value: number }[];
  chart: { points: { label: string; value: number }[] };
  tables: { title: string; columns: { label: string }[]; rows: (string | number | null)[][] }[];
};
let admin: Staff, manager: Staff, member: Staff, stranger: Staff;
let syrup: Product, balm: Product;
/** The orders by what became of them. */
const id = { near: "", far: "", back: "", cancelled: "", waiting: "" };

async function product(retailPaise: number, taxBasisPoints: number) {
  const row = await shop.createProduct({ status: "PUBLISHED", mrpPaise: retailPaise, retailPaise, taxBasisPoints });
  return { ...row, batch: await shop.createBatch(row.variant.id, { quantity: 50, mrpPaise: retailPaise }) };
}
const read = async (staff: Staff, path: string) => {
  const { status, body } = await staff.client.get(`/v1/admin/reports/${path}`);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as Report;
};
const figure = (report: Report, label: string) => report.figures.find((row) => row.label === label)!.value;
const table = (report: Report, title: string) => report.tables.find((row) => row.title === title)!;
const column = (report: Report, title: string, label: string) => {
  const { columns, rows } = table(report, title);
  const index = columns.findIndex((item) => item.label === label);
  expect(index, `${title}: ${label}`).toBeGreaterThanOrEqual(0);
  return rows.reduce((sum, row) => sum + Number(row[index]), 0);
};
const row = (report: Report, title: string, name: string) => table(report, title).rows.find(([first]) => first === name)?.slice(1);
const total = <T>(rows: T[], field: (item: T) => number) => rows.reduce((sum, item) => sum + field(item), 0);

/** The documents themselves, for the orders given. */
async function documents(...orders: string[]) {
  const where = { order: { publicId: { in: orders } } };
  const include = { lines: true };
  const [invoices, notes] = [await db.invoice.findMany({ where, include }), await db.creditNote.findMany({ where, include })];
  const net = (of: (document: (typeof invoices)[number] | (typeof notes)[number]) => number) => total(invoices, of) - total(notes, of);
  return { invoices, notes, net };
}

/** The application may not change documents or stock movements, so the dates are set with the account for migrations. */
async function inThePast(work: (run: (sql: string, values: unknown[]) => Promise<unknown>) => Promise<void>) {
  const url = new URL(testDatabaseUrls().migrator);
  const connection = await mariadb.createConnection({
    host: url.hostname, port: Number(url.port), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: "healtheasy_test", allowPublicKeyRetrieval: true, timezone: "Z",
  });
  try {
    await work((sql, values) => connection.query(sql, values));
  } finally {
    await connection.end();
  }
}

beforeAll(async () => {
  await setCompany(shop);
  admin = await shop.createStaff({ role: "admin" });
  manager = await shop.createStaff({ role: "manager", modules: ["reports"] });
  member = await shop.createStaff({ role: "staff", modules: ["orders"], managerId: manager.id });
  stranger = await shop.createStaff({ role: "staff", modules: ["orders"] });
  [syrup, balm] = [await product(118_00, 1800), await product(99_99, 1200)];

  id.near = (await deliveredOrder(shop, admin.client, [[syrup, 2], [balm, 1]])).id;
  id.far = (await deliveredOrder(shop, admin.client, [[syrup, 3]], { shipping: BENGALURU })).id;
  id.back = (await paidOrder(shop, [[syrup, 1], [balm, 2]])).id;
  const { body: sent } = await send(admin.client, id.back);
  await admin.client.post(`/v1/admin/orders/${id.back}/undelivered`, { items: sent.items.map(({ id: itemId, quantity }: { id: string; quantity: number }) => ({ itemId, sellable: quantity, discarded: 0 })) });
  const cancelled = await paidOrder(shop, [[balm, 1]]);
  id.cancelled = cancelled.id;
  await cancelled.client.post(`/v1/store/orders/${cancelled.id}/cancel?key=${cancelled.key}`, { reason: "Ordered twice" });
  id.waiting = (await placeOrder(shop.client("customer"), [[balm, 1]])).body.id;

  const { body: far } = await admin.client.get(`/v1/admin/orders/${id.far}`);
  expect((await admin.client.post(`/v1/admin/orders/${id.far}/refunds`, { reason: "One was damaged", items: [{ itemId: far.items[0].id, quantity: 1 }] })).status).toBe(201);
  // Paid by the test provider: the refunds of the parcel that came back and of the damaged unit. The cancelled order still waits.
  for (const { id: refund } of await db.refund.findMany({ where: { order: { publicId: { in: [id.back, id.far] } } } })) expect(await sendRefund(shop.services, refund)).toBe(true);

  const business = await shop.createOrganisation({ status: "APPROVED" });
  const order = (publicId: string, createdAt: string, data: object = {}) => db.order.update({ where: { publicId }, data: { createdAt: new Date(createdAt), ...data } });
  // 23:45 on 10 June and 00:15 on 11 June in India: the same day in UTC.
  const near = await order(id.near, "2024-06-10T18:15:00Z", { assignedStaffId: member.id });
  const farRow = await order(id.far, "2024-06-10T18:45:00Z", { assignedStaffId: stranger.id, organisationId: business.id });
  const back = await order(id.back, "2024-06-12T06:00:00Z");
  const gone = await order(id.cancelled, "2024-06-13T06:00:00Z", { assignedStaffId: stranger.id });
  await order(id.waiting, "2024-06-13T06:00:00Z");
  const refund = (orderId: bigint, createdAt: string, completedAt: string | null) => db.refund.updateMany({ where: { orderId }, data: { createdAt: new Date(createdAt), completedAt: completedAt && new Date(completedAt) } });
  await refund(farRow.id, "2024-06-14T06:00:00Z", "2024-06-15T06:00:00Z");
  // Asked for in May, paid in June.
  await refund(back.id, "2024-05-31T06:00:00Z", "2024-06-03T06:00:00Z");
  await refund(gone.id, "2024-06-13T06:00:00Z", null);
  await inThePast(async (run) => {
    await run("UPDATE invoices SET issued_on = '2024-06-11' WHERE order_id IN (?, ?)", [near.id, farRow.id]);
    // This invoice is from May, so in June only its credit note counts.
    await run("UPDATE invoices SET issued_on = '2024-05-31' WHERE order_id = ?", [back.id]);
    await run("UPDATE credit_notes SET issued_on = '2024-06-14' WHERE order_id IN (?, ?)", [farRow.id, back.id]);
    await run("UPDATE stock_movements SET created_at = '2024-06-11 06:00:00' WHERE level_id IN (?, ?)", [syrup.batch.level.id, balm.batch.level.id]);
  });
}, 90_000);
afterAll(shop.close);

describe("sales", () => {
  it("equal the invoices minus the credit notes, in the figures, the chart and every table", async () => {
    const report = await read(admin, `sales?${JUNE}`);
    const { invoices, notes } = await documents(id.near, id.far);
    const { notes: back } = await documents(id.back);
    const credits = [...notes, ...back];
    expect([invoices.length, credits.length]).toEqual([2, 2]);
    const net = (of: (item: (typeof invoices)[number]["lines"][number] | (typeof notes)[number]["lines"][number]) => number) => total(invoices.flatMap(({ lines }) => lines), of) - total(credits.flatMap(({ lines }) => lines), of);
    const [invoiced, credited] = [total(invoices, ({ totalPaise }) => totalPaise), total(credits, ({ totalPaise }) => totalPaise)];
    const gst = net(({ cgstPaise, sgstPaise, igstPaise }) => cgstPaise + sgstPaise + igstPaise);

    expect(figure(report, "Invoiced")).toBe(invoiced);
    expect(figure(report, "Credited")).toBe(credited);
    expect(figure(report, "Net sales")).toBe(invoiced - credited);
    expect(figure(report, "GST, minus credit notes")).toBe(gst);
    expect(figure(report, "Invoices")).toBe(2);
    expect(figure(report, "Average invoice")).toBe(Math.round(invoiced / 2));

    expect(report.chart.points).toHaveLength(30);
    expect(report.chart.points.filter(({ value }) => value)).toEqual([{ label: "2024-06-11", value: invoiced }, { label: "2024-06-14", value: -credited }]);

    for (const [label, field] of [["Taxable value", "taxablePaise"], ["CGST", "cgstPaise"], ["SGST", "sgstPaise"], ["IGST", "igstPaise"], ["Total", "totalPaise"]] as const) {
      expect(column(report, "By GST rate", label), label).toBe(net((item) => item[field]));
    }
    for (const [rate, taxable] of table(report, "By GST rate").rows) expect(taxable).toBe(net((item) => (item.taxRate === rate ? item.taxablePaise : 0)));
    expect(column(report, "By GST rate", "Total")).toBe(invoiced - credited);
    expect(column(report, "Best-selling products", "Value")).toBe(invoiced - credited);
    // Five syrups were invoiced, one was refunded and one came back. One balm was sold and two came back.
    const sold = table(report, "Best-selling products").rows.map(([, sku, units]) => [sku, units]);
    expect(sold).toEqual([[syrup.variant.sku, 3], [balm.variant.sku, -1], [null, null]]);
    expect(column(report, "Retail and business", "Net sales")).toBe(invoiced - credited);
    expect(row(report, "Retail and business", "Business")).toEqual([1, ...(await documents(id.far).then(({ invoices: [invoice], notes: [note], net: left }) => [invoice!.totalPaise, note!.totalPaise, left(({ totalPaise }) => totalPaise)]))]);
  });

  it("a manager sees only the team's orders and those of nobody", async () => {
    const report = await read(manager, `sales?${JUNE}`);
    const [near, back] = [await documents(id.near), await documents(id.back)];
    expect(figure(report, "Invoiced")).toBe(near.invoices[0]!.totalPaise);
    expect(figure(report, "Credited")).toBe(back.notes[0]!.totalPaise);
    for (const [title, label] of [["By GST rate", "Total"], ["Best-selling products", "Value"], ["Retail and business", "Net sales"]] as const) expect(column(report, title, label)).toBe(figure(report, "Net sales"));
    const other = await shop.createStaff({ role: "manager", modules: ["reports"] });
    expect(figure(await read(other, `sales?${JUNE}`), "Invoiced")).toBe(0);
    expect((await read(other, `orders?${JUNE}`)).figures[0]!.value).toBe(1);
  });

  it("gives the dashboard the same net sales, by month for a long period", async () => {
    const period = readPeriod({ from: new Date("2024-04-01"), to: new Date("2025-03-31") });
    const { net } = await documents(id.near, id.far, id.back);
    const sales = await netSales(db, { ...admin, scope: "ALL" } as never, period);
    expect(sales.netPaise).toBe(net(({ totalPaise }) => totalPaise));
    expect(sales.invoices).toBe(3);
    expect(sales.points).toHaveLength(12);
    expect(sales.points.slice(0, 3).map(({ label }) => label)).toEqual(["2024-04", "2024-05", "2024-06"]);
    expect(total(sales.points, ({ value }) => value)).toBe(sales.netPaise);
  });

  it("are all zero in a period without documents", async () => {
    const report = await read(admin, "sales?from=2023-01-01&to=2023-01-31");
    expect(report.figures.map(({ value }) => value)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(report.chart.points).toHaveLength(31);
    expect(table(report, "By GST rate").rows).toEqual([]);
  });
});

describe("orders", () => {
  it("count what was confirmed, and name what never was", async () => {
    const report = await read(admin, `orders?${JUNE}`);
    const orders = await db.order.findMany({ where: { publicId: { in: [id.near, id.far, id.back, id.cancelled] } }, include: { items: true } });
    const value = total(orders, ({ totalPaise }) => totalPaise);
    expect(report.figures.map((item) => item.value)).toEqual([4, value, Math.round(value / 4), total(orders.flatMap(({ items }) => items), ({ quantity }) => quantity), 1, 1]);
    for (const title of ["By payment method", "Retail and business", "By delivery state"]) {
      expect(column(report, title, "Orders"), title).toBe(4);
      expect(column(report, title, "Value"), title).toBe(value);
    }
    expect(table(report, "By status now").rows.filter(([, count]) => count).map(([label, count]) => [label, count])).toEqual([
      ["Delivered", 2], ["Came back undelivered", 1], ["Cancelled after confirmation", 1], ["Not counted: still waiting to be confirmed", 1],
    ]);
    expect(row(report, "By delivery state", "Karnataka")![0]).toBe(1);
  });

  it("begin a new day at midnight in India", async () => {
    const [before, after] = [await read(admin, "orders?from=2024-06-10&to=2024-06-10"), await read(admin, "orders?from=2024-06-11&to=2024-06-11")];
    const [near, far] = [await db.order.findUniqueOrThrow({ where: { publicId: id.near } }), await db.order.findUniqueOrThrow({ where: { publicId: id.far } })];
    expect([figure(before, "Orders"), figure(before, "Value")]).toEqual([1, near.totalPaise]);
    expect([figure(after, "Orders"), figure(after, "Value")]).toEqual([1, far.totalPaise]);
    expect(after.chart.points).toEqual([{ label: "2024-06-11", value: 1 }]);
  });
});

it("stock shows the movements of the period and the units there are now", async () => {
  const report = await read(admin, `stock?${JUNE}`);
  // Syrup: 50 in, 6 out, 1 back. Balm: 50 in, 3 out, 2 back.
  expect(report.figures.slice(0, 4).map(({ value }) => value)).toEqual([100, 9, 3, 0]);
  const own = table(report, "By product").rows.filter(([, sku]) => sku === syrup.variant.sku || sku === balm.variant.sku);
  const levels = await db.stockLevel.findMany({ where: { id: { in: [syrup.batch.level.id, balm.batch.level.id] } }, orderBy: { id: "asc" } });
  const now = (item: Product) => levels.find(({ id: level }) => level === item.batch.level.id)!;
  for (const [item, numbers] of [[syrup, [50, 6, 1, 0]], [balm, [50, 3, 2, 0]]] as const) {
    const { onHand, reserved } = now(item);
    expect(own.find(([, sku]) => sku === item.variant.sku)!.slice(2)).toEqual([...numbers, onHand, reserved, onHand * item.batch.mrpPaise]);
  }
  expect(now(balm).reserved).toBe(1);
  expect(column(report, "By product", "On hand now")).toBe(figure(report, "On hand now"));
  expect(column(report, "By product", "Value at MRP now")).toBe(figure(report, "Value at MRP now"));
  expect(column(report, "By type of change", "Units")).toBe(100 - 9 + 3);
});

it("near expiry lists batches with units, and expired ones on their own", async () => {
  const [soon, gone, empty] = [
    await shop.createBatch(syrup.variant.id, { quantity: 7, expiresInDays: 20, mrpPaise: 50_00 }),
    await shop.createBatch(syrup.variant.id, { quantity: 4, madeDaysAgo: 100, expiresInDays: -1 }),
    await shop.createBatch(syrup.variant.id, { quantity: 1, expiresInDays: 20 }),
  ];
  expect((await admin.client.post(`/v1/admin/batches/${empty.publicId}/movements`, { type: "DAMAGE", quantity: -1, reason: "Broken" })).status).toBe(200);
  const today = indiaDate();
  const report = await read(admin, "near-expiry");
  expect([report.from, report.to]).toEqual([toDay(today), toDay(addDays(today, (await db.setting.findUniqueOrThrow({ where: { key: "stock" } }).then(({ value }) => (value as { nearExpiryDays: number }).nearExpiryDays))))]);
  const find = (from: Report, title: string, batch: { batchNumber: string }) => table(from, title).rows.find((cells) => cells[2] === batch.batchNumber);
  expect(find(report, "Batches near expiry", soon)!.slice(3)).toEqual([toDay(soon.expiresOn), 20, toDay(soon.sellUntil), 7, 350_00, null]);
  expect(find(report, "Expired batches", gone)!.slice(3, 7)).toEqual([toDay(gone.expiresOn), -1, toDay(gone.sellUntil), 4]);
  expect(find(report, "Batches near expiry", gone) ?? find(report, "Batches near expiry", empty)).toBeUndefined();
  expect(column(report, "Batches near expiry", "Units")).toBe(figure(report, "Units near expiry"));
  expect(total(report.chart.points, ({ value }) => value)).toBe(figure(report, "Units near expiry"));

  const later = await read(admin, `near-expiry?from=${toDay(addDays(today, 21))}`);
  expect(find(later, "Batches near expiry", soon)).toBeUndefined();
  expect(find(later, "Expired batches", gone)).toBeDefined();
});

it("refunds separate what was asked for from what was paid", async () => {
  const report = await read(admin, `refunds?${JUNE}`);
  const refund = (order: string) => db.refund.findFirstOrThrow({ where: { order: { publicId: order } } }).then(({ amountPaise }) => amountPaise);
  const [far, back, waiting] = [await refund(id.far), await refund(id.back), await refund(id.cancelled)];
  expect(report.figures.map(({ value }) => value)).toEqual([far + back, 2, far + waiting, 2, waiting, 0, 2]);
  expect(report.chart.points.filter(({ value }) => value)).toEqual([{ label: "2024-06-03", value: back }, { label: "2024-06-15", value: far }]);
  expect(table(report, "By reason").rows).toEqual([
    ["Return", 0, 0, 0, 0], ["Cancelled order", 1, waiting, 0, 0], ["Came back undelivered", 0, 0, 1, back], ["Other, started by staff", 1, far, 1, far],
  ]);
  expect(column(report, "By method", "Amount paid back")).toBe(far + back);
  expect(column(report, "Requested in this period, by status now", "Amount")).toBe(far + waiting);
  // The order of the stranger is not the manager's business.
  expect((await read(manager, `refunds?${JUNE}`)).figures.slice(0, 4).map(({ value }) => value)).toEqual([back, 1, 0, 0]);
});

it("leads count new ones by day in India, and conversions by the day they happened", async () => {
  const lead = (createdAt: string, data: object = {}) => db.lead.create({ data: { source: "PHONE", name: "Asha Rao", phone: "+919812345678", createdAt: new Date(createdAt), ...data } });
  await lead("2024-06-10T18:15:00Z", { assignedStaffId: member.id });
  await lead("2024-06-10T18:45:00Z", { assignedStaffId: stranger.id, source: "EVENT", status: "CONVERTED", convertedAt: new Date("2024-07-02T06:00:00Z") });
  await lead("2024-06-20T06:00:00Z", { status: "LOST" });
  await lead("2024-05-01T06:00:00Z", { status: "CONVERTED", convertedAt: new Date("2024-06-30T18:29:00Z") });
  const report = await read(admin, `leads?${JUNE}`);
  expect(report.figures.map(({ value }) => value)).toEqual([3, 1, 3333, 1]);
  expect(report.chart.points.filter(({ value }) => value).map(({ label }) => label)).toEqual(["2024-06-10", "2024-06-11", "2024-06-20"]);
  expect(row(report, "By source", "Event")).toEqual([1, 1, 10_000]);
  expect(column(report, "By status now", "Leads")).toBe(3);
  // Two employees have the same name here, and each has a line.
  expect(table(report, "By employee").rows).toHaveLength(3);
  expect((await read(manager, `leads?${JUNE}`)).figures.map(({ value }) => value)).toEqual([2, 0, 0, 1]);
});

describe("access and downloads", () => {
  it("refuses staff, people without the permission and strangers", async () => {
    const plain = await shop.createStaff({ role: "manager", modules: ["orders", "invoices"] });
    const status = async (client: Staff["client"], path: string) => (await client.get(`/v1/admin/reports/${path}`)).status;
    for (const report of ["sales", "orders", "stock", "near-expiry", "refunds", "leads"]) expect([await status(member.client, report), await status(plain.client, report), await status(shop.client("staff"), report)], report).toEqual([403, 403, 401]);
    expect(await status(manager.client, "sales")).toBe(200);
    expect(await status(manager.client, `sales/export?${JUNE}&format=csv`)).toBe(403);
    expect(await status(admin.client, "profit")).toBe(400);
  });

  it("explains a wrong period", async () => {
    for (const query of ["from=2024-06-02&to=2024-06-01", "from=2023-01-01&to=2024-06-01", "from=2024-02-31"]) {
      const { status, body } = await admin.client.get(`/v1/admin/reports/sales?${query}`);
      expect([status, body.error.fields.length], query).toEqual([400, 1]);
    }
  });

  it("the files hold the numbers of the page, and are in the audit log", async () => {
    const report = await read(admin, `sales?${JUNE}`);
    const rupees = (paise: number) => (paise / 100).toFixed(2);
    const csv = await admin.client.get(`/v1/admin/reports/sales/export?${JUNE}&format=csv`);
    expect(csv.headers["content-disposition"]).toBe('attachment; filename="healtheasy-sales-2024-06-01-2024-06-30.csv"');
    const lines = csv.text.split("\r\n");
    expect(lines).toContain(`Net sales,${figure(report, "Net sales") / 100},₹`);
    expect(lines).toContain(`2024-06-14,${rupees(report.chart.points[13]!.value)}`);
    for (const [name, invoices, ...amounts] of table(report, "Retail and business").rows) expect(lines).toContain([name, invoices, ...amounts.map((paise) => rupees(Number(paise)))].join(","));
    for (const [rate, ...amounts] of table(report, "By GST rate").rows) expect(lines).toContain([Number(rate) / 100, ...amounts.map((paise) => rupees(Number(paise)))].join(","));

    const excel = await admin.client.send("get", `/v1/admin/reports/sales/export?${JUNE}&format=xlsx`);
    expect(excel.headers["content-type"]).toContain("spreadsheetml");
    const saved = await db.auditLog.findMany({ where: { actorId: admin.publicId, action: "report.exported" }, orderBy: { id: "asc" } });
    const changes = { report: "sales", from: "2024-06-01", to: "2024-06-30" };
    expect(saved).toMatchObject([{ changes: { ...changes, format: "csv" } }, { changes: { ...changes, format: "xlsx" } }]);
  });

  it("makes an Excel file of every report", async () => {
    for (const report of ["sales", "orders", "stock", "near-expiry", "refunds", "leads"]) {
      const { tables } = await read(admin, report);
      const cookies = [...admin.client.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
      const { status, body } = await request(shop.app).get(`/v1/admin/reports/${report}/export?format=xlsx`).set({ "X-Internal-Key": "c".repeat(64), "X-Client-IP": admin.client.ip, Cookie: cookies }).buffer(true).parse((res, done) => {
        const parts: Buffer[] = [];
        res.on("data", (part: Buffer) => parts.push(part)).on("end", () => done(null, Buffer.concat(parts)));
      });
      expect(status, report).toBe(200);
      const files = unzipSync(new Uint8Array(body as Buffer));
      // One sheet for the figures and one for the chart.
      expect(Object.keys(files).filter((name) => name.startsWith("xl/worksheets/")), report).toHaveLength(tables.length + 2);
      expect(strFromU8(files["xl/worksheets/sheet1.xml"]!)).toContain("Figure");
    }
  });
});
