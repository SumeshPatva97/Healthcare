import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import readXlsxFile from "read-excel-file/node";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { toCsv, toXlsx, type Cell } from "../../src/lib/spreadsheet.js";
import { busyTransaction } from "../../src/lib/transactions.js";
import { ALL_PERMISSIONS } from "../../src/modules/access/catalogue.js";
import { COLUMNS } from "../../src/modules/catalogue/import-file.js";
import { EXPORTS } from "../../src/modules/reports/exports.js";
import { reserveStock } from "../../src/modules/stock/stock.js";
import { extraPermissions } from "./support/extra-permissions.js";
import { createHarness } from "./support/harness.js";
import { SHIP_TO, deliveredOrder, setCompany } from "./support/orders.js";

vi.mock("../../src/modules/access/staff-principal.js", async (original) => (await import("./support/extra-permissions.js")).withExtras(original));

const h = createHarness();
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
type Client = Staff["client"];
type Format = "csv" | "xlsx";
let admin: Staff;
beforeAll(async () => void (admin = await h.createStaff({ role: "admin" })));
afterAll(h.close);

/** Sends the login of a client, but keeps the bytes of the file as they are. */
async function download({ cookies, ip }: Client, path: string) {
  const response = await request(h.app)
    .get(`/v1/admin/${path}`)
    .set({ "X-Internal-Key": h.services.config.internalApiKey, "X-Client-IP": ip, Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") })
    .buffer()
    .parse((stream, done) => {
      const parts: Buffer[] = [];
      stream.on("data", (part: Buffer) => parts.push(part));
      stream.on("end", () => done(null, Buffer.concat(parts)));
    });
  return { status: response.status, headers: response.headers as Record<string, string>, file: response.body as Buffer };
}
const cells = async (file: Buffer, format: Format): Promise<Cell[][]> => (format === "csv" ? (parse(file, { bom: true }) as string[][]) : ((await readXlsxFile(file))[0]!.data as Cell[][]));

/** The rows of a list, each as an object with the headings as keys. */
async function read(client: Client, path: string, format: Format = "csv") {
  const { status, file } = await download(client, `${path}${path.includes("?") ? "&" : "?"}format=${format}`);
  expect(status, file.toString()).toBe(200);
  const [headings = [], ...rows] = await cells(file, format);
  return rows.map((row) => Object.fromEntries(headings.map((heading, index) => [String(heading), row[index] ?? null])));
}

const DATED = ["orders", "quotes", "returns", "refunds", "customers", "organisations", "leads", "complaints"];
/** No other test makes records in this month, so a file holds only what is made here. */
const PERIOD = "from=2021-04-01&to=2021-04-30";
const SECRETS = ["v1.sealed-bank-details", "f".repeat(64), "$argon2", "UPI asha@bank", "Call me after six", "Ring the bell"];

/** One record in every list, all looked after by the same employee. */
async function createRecords(assignedStaffId: bigint, name: string, createdAt = new Date("2021-04-15T10:00:00Z")) {
  const mark = randomUUID();
  const { owner, ...business } = await h.createOrganisation({ assignedStaffId, status: "APPROVED" });
  await db.organisation.update({ where: { id: business.id }, data: { legalName: `${name} Stores`, createdAt } });
  await db.customer.update({ where: { id: owner.id }, data: { name, createdAt, phone: "+919812345678" } });
  const { variant } = await h.createProduct();
  const contact = { name, email: owner.email, phone: "+919812345678" };
  const order = await db.order.create({
    data: {
      number: `HE-${mark.slice(0, 13).toUpperCase()}`, reservationRef: mark, customerId: owner.id, assignedStaffId, status: "DELIVERED", paymentMethod: "COD", email: owner.email, phone: contact.phone, createdAt,
      placeOfSupply: "27", taxIncluded: true, subtotalPaise: 1180_50, shippingPaise: 50_00, taxPaise: 187_70, totalPaise: 1230_50, codeHash: "f".repeat(64), buyerNote: "Ring the bell",
      addresses: { create: (["SHIPPING", "BILLING"] as const).map((kind) => ({ kind, name, phone: contact.phone, line1: "12 MG Road", city: "Pune", stateCode: "27", pincode: "411001" })) },
      payment: { create: { method: "COD", status: "PAID", paidAt: createdAt, amountPaise: 1230_50, refundedPaise: 100_00 } },
      items: { create: { variantId: variant.id, productName: "Whey", variantName: "1 kg", sku: variant.sku, hsnCode: "2106", quantity: 3, weightGrams: 100, mrpPaise: 400_00, unitPricePaise: 393_50, taxRate: 1800, taxablePaise: 1000_42, taxPaise: 180_08, totalPaise: 1180_50 } },
    },
    include: { items: true, payment: true },
  });
  const returned = await db.returnRequest.create({
    data: { orderId: order.id, reason: "WRONG_ITEM", details: "Pay to UPI asha@bank", destinationEncrypted: "v1.sealed-bank-details", createdAt, items: { create: { orderItemId: order.items[0]!.id, quantity: 2 } } },
  });
  await db.refund.create({
    data: { orderId: order.id, paymentId: order.payment!.id, returnRequestId: returned.id, method: "MANUAL", status: "REQUESTED", amountPaise: 100_00, lines: [], reason: "Order cancelled: send it to UPI asha@bank", destinationEncrypted: "v1.sealed-bank-details", createdAt },
  });
  const quote = await db.quote.create({
    data: { number: `HQ-${mark.slice(0, 13)}`, organisationId: business.id, customerId: owner.id, assignedStaffId, address: {}, buyerNote: "Call me after six", createdAt, items: { create: { variantId: variant.id, quantity: 20, listPricePaise: 76_27, unitPricePaise: 60_05 } } },
  });
  await db.lead.create({ data: { ...contact, source: "WALK_IN", assignedStaffId, createdAt, activities: { create: { type: "MESSAGE", body: "Call me after six" } } } });
  const complaint = await db.grievance.create({
    data: { ...contact, number: `HC-${mark.slice(0, 13)}`, assignedStaffId, category: "DELIVERY", subject: "Late parcel", acknowledgeBy: createdAt, resolveBy: createdAt, createdAt, messages: { create: { body: "Pay to UPI asha@bank" } } },
  });
  return { order, quote, complaint, owner };
}

describe("who gets a file", () => {
  it("has a route for every list, and refuses a role without the export right", async () => {
    expect(EXPORTS.map(({ list }) => list)).toEqual([...DATED, "products", "stock"]);
    for (const { list, permission } of EXPORTS) {
      expect(permission).toBe(`${list}:export`);
      const member = await h.createStaff({ role: "staff", modules: [list as "orders"] });
      expect((await download(member.client, `exports/${list}`)).status, list).toBe(403);
    }
    expect((await download(h.client("staff"), "exports/orders")).status).toBe(401);
  });

  it("gives a manager only the rows of their team, in every list", async () => {
    const [manager, other] = [await h.createStaff({ role: "manager" }), await h.createStaff({ role: "manager" })];
    // Managers may not export every list by default. This one may.
    extraPermissions.set(manager.id, ALL_PERMISSIONS.filter((key) => /:(read|export)$/.test(key)));
    const [member, stranger] = [await h.createStaff({ role: "staff", managerId: manager.id }), await h.createStaff({ role: "staff", managerId: other.id })];
    const [ours, theirs] = [`Ours ${randomUUID()}`, `Theirs ${randomUUID()}`];
    const { owner } = await createRecords(member.id, ours);
    await createRecords(stranger.id, theirs);
    // An order of the same customer with the other team must not be counted.
    await db.order.updateMany({ where: { email: owner.email }, data: { customerId: owner.id } });
    await db.order.create({ data: { addresses: SHIP_TO, number: `HE-${randomUUID().slice(0, 13)}`, reservationRef: randomUUID(), customerId: owner.id, assignedStaffId: stranger.id, paymentMethod: "COD", email: owner.email, phone: "+919812345678", placeOfSupply: "27", taxIncluded: true, subtotalPaise: 1, taxPaise: 0, totalPaise: 1 } });

    for (const list of DATED) {
      const mine = JSON.stringify(await read(manager.client, `exports/${list}?${PERIOD}`));
      expect([mine.includes(ours), mine.includes(theirs)], list).toEqual([true, false]);
      const all = JSON.stringify(await read(admin.client, `exports/${list}?${PERIOD}`));
      expect([all.includes(ours), all.includes(theirs)], list).toEqual([true, true]);
    }
    expect(await read(manager.client, `exports/customers?${PERIOD}`)).toMatchObject([{ Name: ours, Orders: "1", Business: `${ours} Stores` }]);
  });
});

describe("what is in a file", () => {
  it("holds the same rows as CSV and as Excel, with rupees, days in India and no formulas", async () => {
    const name = `=HYPERLINK("http://bad.test","${randomUUID()}")`;
    const { order, quote, complaint, owner } = await createRecords(admin.id, name, new Date("2021-06-30T18:30:00Z"));
    const july = "from=2021-07-01&to=2021-07-01";
    for (const [format, buyer, number] of [["csv", `'${name}`, (value: number) => value.toFixed(2)], ["xlsx", name, (value: number) => value]] as const) {
      const [row, ...others] = await read(admin.client, `exports/orders?${july}`, format);
      expect(others).toEqual([]);
      expect(row).toMatchObject({
        Order: order.number, Placed: "2021-07-01", Status: "Delivered", "Payment method": "Cash on delivery", Paid: "Yes", Buyer: buyer, Email: owner.email, City: "Pune", State: "Maharashtra", "PIN code": "411001",
        Units: format === "csv" ? "3" : 3, Goods: number(1180.5), "Total with GST": number(1230.5), Refunded: number(100),
      });
      expect(await read(admin.client, `exports/customers?${july}`, format)).toMatchObject([{ Name: buyer, Joined: "2021-07-01", Status: "Active" }]);
      expect(await read(admin.client, `exports/quotes?${july}`, format)).toMatchObject([{ Quote: quote.number, Contact: buyer, "Goods without GST": number(1201) }]);
      expect(await read(admin.client, `exports/returns?${july}`, format)).toMatchObject([{ Order: order.number, Reason: "Wrong item", Refund: number(100) }]);
      expect(await read(admin.client, `exports/refunds?${july}`, format)).toMatchObject([{ Order: order.number, Amount: number(100), Reason: "Order cancelled" }]);
      expect(await read(admin.client, `exports/complaints?${july}`, format)).toMatchObject([{ Complaint: complaint.number, Subject: "Late parcel", About: "Delivery" }]);
      expect(await read(admin.client, `exports/leads?${july}`, format)).toMatchObject([{ Name: buyer, "Came through": "Walk in" }]);
      expect(await read(admin.client, `exports/organisations?${july}`, format)).toMatchObject([{ Type: "Retailer", Status: "Approved", Email: owner.email }]);
    }
    // One minute before midnight in India was still the day before.
    expect(await read(admin.client, "exports/orders?from=2021-06-30&to=2021-06-30")).toEqual([]);
    await db.order.update({ where: { id: order.id }, data: { status: "EXPIRED" } });
    expect(await read(admin.client, `exports/orders?${july}`)).toEqual([]);
  });

  it("never holds bank details, codes, hashes or what customers wrote in messages", async () => {
    await createRecords(admin.id, "Asha Rao", new Date("2021-08-15T10:00:00Z"));
    for (const { list } of EXPORTS) {
      const { status, file } = await download(admin.client, `exports/${list}?from=2021-08-01&to=2021-08-31`);
      expect(status).toBe(200);
      for (const secret of SECRETS) expect(file.includes(secret), `${list}: ${secret}`).toBe(false);
    }
  });

  it("shows every batch with its stock and why it cannot be sold", async () => {
    const { variant, name } = await h.createProduct();
    const [good, late, expired] = [await h.createBatch(variant.id, { quantity: 7 }), await h.createBatch(variant.id, { expiresInDays: 10 }), await h.createBatch(variant.id, { expiresInDays: -1 })];
    await busyTransaction(db, (tx) => reserveStock(tx, { reference: randomUUID(), items: [{ variantId: variant.id, quantity: 2 }], expiresAt: new Date(Date.now() + 15 * 60_000) }));
    const rows = (await read(admin.client, "exports/stock", "xlsx")).filter(({ SKU }) => SKU === variant.sku);
    expect(rows.map((row) => [row["Batch"], row["Status"]])).toEqual([[expired.batchNumber, "Expired"], [late.batchNumber, "Too close to expiry"], [good.batchNumber, "On sale"]]);
    expect(rows[2]).toMatchObject({ Product: name, "On hand": 7, "Held for customers": 2, "Expires on": toDay(good.expiresOn), "Last day of sale": toDay(good.sellUntil), MRP: 100 });
  });
});

describe("products", () => {
  it.each(["csv", "xlsx"] as const)("can be read by the import again from %s, with nothing lost", async (format) => {
    const product = await h.createProduct({ status: "PUBLISHED", mrpPaise: 1299_50, retailPaise: 999_99 });
    const wholesale = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "WHOLESALE" } });
    const parent = await db.category.create({ data: { name: `Parent ${randomUUID()}`, slug: randomUUID() } });
    await db.category.update({ where: { id: product.category.id }, data: { parentId: parent.id } });
    const details = { summary: 'Whey, "pure"', description: "First line\nSecond line", searchKeywords: "protein; whey" };
    await db.product.update({
      where: { id: product.id },
      data: {
        ...details,
        ingredients: { create: [{ position: 0, name: "Whey: isolate", quantity: null }, { position: 1, name: "Cocoa", quantity: "5 g" }, { position: 2, name: "Salt", quantity: null }] },
        nutrients: { create: [{ position: 0, name: "Energy", per100: "380 kcal", perServing: null }, { position: 1, name: "Protein", per100: null, perServing: "22 g" }] },
      },
    });
    await db.productVariant.update({ where: { id: product.variant.id }, data: { barcode: format === "csv" ? "4006381333931" : "5901234123457", wholesaleMinQuantity: 12, wholesaleMultiple: 6, prices: { create: [{ priceListId: wholesale.id, minQuantity: 1, pricePaise: 700_10 }, { priceListId: wholesale.id, minQuantity: 50, pricePaise: 650_00 }] } } });
    await db.productVariant.create({ data: { productId: product.id, position: 1, sku: `${product.variant.sku}-B`, name: "Large", netQuantity: "2 units", weightGrams: 200, mrpPaise: 2000_00 } });
    const load = () =>
      db.product.findFirstOrThrow({
        where: { name: product.name, brandId: product.brand.id, status: { not: "ARCHIVED" } },
        select: {
          name: true, brandId: true, classId: true, taxClassId: true, summary: true, description: true, searchKeywords: true, compliance: { omit: { productId: true } }, categories: { select: { categoryId: true } },
          ingredients: { omit: { productId: true }, orderBy: { position: "asc" } }, nutrients: { omit: { productId: true }, orderBy: { position: "asc" } },
          variants: {
            select: { sku: true, barcode: true, name: true, netQuantity: true, weightGrams: true, mrpPaise: true, wholesaleMinQuantity: true, wholesaleMultiple: true, position: true, prices: { where: { minQuantity: 1 }, select: { priceListId: true, pricePaise: true }, orderBy: { priceListId: "asc" } } },
            orderBy: { position: "asc" },
          },
        },
      });
    const before = await load();

    const { file } = await download(admin.client, `exports/products?format=${format}`);
    const [headings = [], ...rows] = await cells(file, format);
    expect(headings).toEqual(Object.values(COLUMNS));
    // Other tests have products too, and the import takes 500 rows. So the file is made again with only this product.
    const own = { title: "Products", columns: headings.map((label) => ({ label: String(label), type: "text" as const })), rows: rows.filter(([name]) => name === product.name) };
    expect(own.rows).toHaveLength(2);
    // The import only adds new products, so this one gets out of the way.
    for (const { id, sku } of await db.productVariant.findMany({ where: { productId: product.id } })) await db.productVariant.update({ where: { id }, data: { sku: `OLD-${sku}`, barcode: null, archivedAt: new Date() } });
    await db.product.update({ where: { id: product.id }, data: { name: `Old ${product.name}`, status: "ARCHIVED" } });

    const again = format === "csv" ? Buffer.from(toCsv([own])) : toXlsx([own]);
    const checked = await admin.client.send("post", `/v1/admin/product-imports?fileName=products.${format}`, again, { "Content-Type": "application/octet-stream" });
    expect(checked.body).toMatchObject({ errorCount: 0, importCount: 2 });
    expect((await admin.client.post(`/v1/admin/product-imports/${checked.body.id}/apply`, { skipErrors: false })).status).toBe(200);
    expect(await load()).toEqual(before);
    // What was archived is in no file.
    expect((await read(admin.client, "exports/products")).some((row) => row["Product name"] === `Old ${product.name}`)).toBe(false);
  });

  it("leaves prices empty for someone who may not see them", async () => {
    const { variant } = await h.createProduct();
    const row = async (staff: Staff) => (await read(staff.client, "exports/products")).find(({ SKU }) => SKU === variant.sku);
    expect(await row(await h.createStaff({ role: "manager", modules: ["products"] }))).toMatchObject({ MRP: "100.00", "Retail price": "" });
    expect(await row(await h.createStaff({ role: "manager", modules: ["products", "pricing"] }))).toMatchObject({ "Retail price": "90.00" });
  });
});

describe("the download", () => {
  const entries = (staff: Staff) => db.auditLog.findMany({ where: { actorId: staff.publicId }, orderBy: { id: "asc" } });

  it("is recorded with the list, the days and the number of rows", async () => {
    const staff = await h.createStaff({ role: "admin" });
    await createRecords(staff.id, "Asha Rao", new Date("2021-10-15T10:00:00Z"));
    const orders = await download(staff.client, "exports/orders?from=2021-10-01&to=2021-10-31&format=xlsx");
    expect(orders.headers).toMatchObject({ "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="healtheasy-orders-2021-10-01-2021-10-31.xlsx"' });
    const stock = await download(staff.client, "exports/stock");
    expect(stock.headers["content-disposition"]).toBe(`attachment; filename="healtheasy-stock-${toDay(indiaDate())}.csv"`);
    const [first, second, ...more] = await entries(staff);
    expect(more).toEqual([]);
    expect(first).toMatchObject({ action: "list.exported", changes: { list: "orders", from: "2021-10-01", to: "2021-10-31", format: "xlsx", rows: 1 } });
    expect(second).toMatchObject({ action: "list.exported", changes: { list: "stock", format: "csv" } });
    expect(second!.changes).not.toHaveProperty("from");
  });

  // Saves 20,001 leads, which takes a while when other tests run too.
  it("is refused for impossible periods and for more rows than one file may have", async () => {
    const staff = await h.createStaff({ role: "admin" });
    const message = async (query: string) => {
      const { status, file } = await download(staff.client, `exports/leads?${query}`);
      const { error } = JSON.parse(file.toString()) as { error: { message: string; fields?: { message: string }[] } };
      return [status, error.fields?.[0]?.message ?? error.message];
    };
    expect(await message("from=2021-10-02&to=2021-10-01")).toEqual([400, "The last day must not be before the first."]);
    expect(await message("from=2020-01-01&to=2021-10-01")).toEqual([400, "Choose a period of up to one year."]);
    const [createdAt, name] = [new Date("2021-12-15T10:00:00Z"), `Many ${randomUUID()}`];
    try {
      for (let start = 0; start < 20_001; start += 2000) await db.lead.createMany({ data: Array.from({ length: Math.min(2000, 20_001 - start) }, () => ({ source: "PHONE" as const, name, phone: "+919812345678", createdAt })) });
      expect(await message("from=2021-12-01&to=2021-12-31")).toEqual([409, "This file would have more than 20,000 rows. Choose a shorter period."]);
    } finally {
      await db.lead.deleteMany({ where: { name } });
    }
    expect(await entries(staff)).toEqual([]);
  }, 60_000);

  it("of invoices is the same as CSV and as Excel, and equals the invoice", async () => {
    await setCompany(h);
    const item = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(item.variant.id);
    const staff = await h.createStaff({ role: "admin" });
    const { id } = await deliveredOrder(h, staff.client, [[item, 2]]);
    const invoice = await db.invoice.findFirstOrThrow({ where: { order: { publicId: id } }, include: { lines: true } });
    const path = `invoices/export?kind=INVOICES&from=${toDay(invoice.issuedOn)}&to=${toDay(invoice.issuedOn)}`;
    const own = async (format: Format) => (await read(staff.client, path, format)).filter((row) => row["Number"] === invoice.number);
    const [csv, xlsx] = [await own("csv"), await own("xlsx")];
    expect(xlsx).toHaveLength(invoice.lines.length);
    expect(xlsx.reduce((sum, row) => sum + Math.round(Number(row["Total"]) * 100), 0)).toBe(invoice.totalPaise);
    expect(csv.map((row) => [row["HSN/SAC"], Number(row["GST %"]), Number(row["Total"])])).toEqual(xlsx.map((row) => [row["HSN/SAC"], row["GST %"], row["Total"]]));
    expect((await download(staff.client, path)).file.toString().split("\r\n")[0]).toBe(
      "\uFEFFDocument,Number,Date,Against invoice,Order,Buyer,Buyer GSTIN,Place of supply,Description,HSN/SAC,Quantity,GST %,Taxable value,CGST,SGST,IGST,Total",
    );
    expect((await entries(staff)).at(-1)).toMatchObject({ action: "invoices.exported", changes: { kind: "INVOICES", format: "csv" } });
    expect((await download(staff.client, `invoices/export?kind=INVOICES&from=${toDay(addDays(invoice.issuedOn, -101))}&to=${toDay(invoice.issuedOn)}`)).status).toBe(400);
  });
});
