import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { expireQuotes } from "../../src/modules/quotes/quotes.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;

const ADDRESS = { name: "Asha Store", phone: "98765 43210", line1: "12 Market Road", line2: null, city: "Pune", stateCode: "27", pincode: "411001" };
const IN_A_WEEK = toDay(addDays(indiaDate(), 7));
type Person = { client: ReturnType<typeof h.client> };

/** Retail price 90 with 18% GST and no wholesale price, so a business normally pays 76.27. */
const LIST = 76_27;

async function setUp({ stock = 100, assignedStaffId }: { stock?: number; assignedStaffId?: bigint } = {}) {
  const business = await h.createOrganisation({ status: "APPROVED", ...(assignedStaffId && { assignedStaffId }) });
  const product = await h.createProduct({ status: "PUBLISHED" });
  if (stock) await h.createBatch(product.variant.id, { quantity: stock });
  return { business, buyer: business.owner, product, variantId: product.variant.publicId };
}
/** Fills the cart directly, because the cart itself may refuse a quantity that is not in stock. */
const fillCart = (customerId: bigint, variantId: bigint, quantity: number) => db.cart.create({ data: { customerId, items: { create: { variantId, quantity } } } });
const ask = (person: Person, body: object = {}) => person.client.post("/v1/store/quotes", { idempotencyKey: randomUUID(), shipping: ADDRESS, note: "Weekly order", ...body });

/** A quote that has been sent at 60.00 for 20 units, with delivery at 100.00: 1300 and 18% GST. */
async function sentQuote(options: Parameters<typeof setUp>[0] = {}) {
  const base = await setUp(options);
  await fillCart(base.buyer.id, base.product.variant.id, 20);
  const asked = await ask(base.buyer);
  expect(asked.status, JSON.stringify(asked.body)).toBe(201);
  const { id } = asked.body;
  const manager = await h.createStaff({ role: "admin" });
  const path = `/v1/admin/quotes/${id}`;
  const edit = async (extra: object = {}) => {
    const { updatedAt } = (await manager.client.get(path)).body;
    return manager.client.patch(path, { updatedAt, items: [{ id: base.variantId, unitPricePaise: 60_00, quantity: 20 }], shippingPaise: 100_00, validUntil: IN_A_WEEK, staffNote: "Best price we can do", ...extra });
  };
  const send = async (updatedAt?: string) => manager.client.post(`${path}/send`, { updatedAt: updatedAt ?? (await manager.client.get(path)).body.updatedAt });
  const edited = await edit();
  expect(edited.status, JSON.stringify(edited.body)).toBe(200);
  const sent = await send();
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  const accept = (extra: object = {}, person: Person = base.buyer) =>
    person.client.post(`/v1/store/quotes/${id}/accept`, { idempotencyKey: randomUUID(), billing: null, paymentMethod: "ONLINE", expectedTotalPaise: 1534_00, ...extra });
  return { ...base, id: id as string, manager, path, edit, send, accept };
}
const orders = (id: string) => db.order.findMany({ where: { quote: { publicId: id } }, include: { items: true, payment: true } });

describe("asking for a quote", () => {
  it("copies the cart at our own prices, empties it, and gives one quote for one form", async () => {
    const manager = await h.createStaff({ role: "manager", modules: ["quotes"] });
    const { buyer, product } = await setUp({ stock: 0, assignedStaffId: manager.id });
    await fillCart(buyer.id, product.variant.id, 20);
    const idempotencyKey = randomUUID();
    const body = { idempotencyKey, items: [{ unitPricePaise: 1 }], unitPricePaise: 1 };
    const [first, second] = await Promise.all([ask(buyer, body), ask(buyer, body)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).toBe(first.body.id);
    expect(first.body).toMatchObject({ status: "REQUESTED", totals: null, canAccept: false, items: [{ quantity: 20, listPricePaise: LIST, unitPricePaise: null }] });
    expect(await db.quote.findMany({ where: { customerId: buyer.id }, include: { items: true } })).toMatchObject([{ assignedStaffId: manager.id, items: [{ unitPricePaise: LIST }] }]);
    expect(await db.cartItem.count({ where: { cart: { customerId: buyer.id } } })).toBe(0);
    expect((await ask(buyer, { idempotencyKey, note: "Something else" })).status).toBe(409);
    expect((await ask(buyer)).body.error.message).toBe("Your cart is empty.");
  });

  it("is for approved businesses, with products and quantities we sell", async () => {
    const retail = await h.createCustomer();
    expect((await ask(retail)).status).toBe(403);
    expect((await retail.client.get("/v1/store/quotes")).status).toBe(403);

    const { buyer, product } = await setUp();
    await db.productVariant.update({ where: { id: product.variant.id }, data: { wholesaleMinQuantity: 10 } });
    await fillCart(buyer.id, product.variant.id, 5);
    expect((await ask(buyer)).body.error.message).toContain("The smallest order for this product is 10 units.");
    await db.productVariant.update({ where: { id: product.variant.id }, data: { wholesaleMinQuantity: 1 } });
    await db.product.update({ where: { id: product.id }, data: { status: "ARCHIVED" } });
    expect((await ask(buyer)).status).toBe(409);
    expect((await ask(buyer, { shipping: { ...ADDRESS, pincode: "900001" } })).body.error.fields[0].path).toBe("shipping.pincode");
    // Nothing was lost by the refusals.
    expect(await db.cartItem.count({ where: { cart: { customerId: buyer.id } } })).toBe(1);
  });
});

describe("offering a price", () => {
  it("shows prices to the buyer only after the quote was sent, and again after a change", async () => {
    const { buyer, id, edit, send, path, manager, accept } = await sentQuote();
    const read = async () => (await buyer.client.get(`/v1/store/quotes/${id}`)).body;
    expect(await read()).toMatchObject({ status: "SENT", message: "Best price we can do", validUntil: IN_A_WEEK, items: [{ unitPricePaise: 60_00, listPricePaise: LIST }], totals: { totalPaise: 1534_00 }, canAccept: true });

    const seen = (await manager.client.get(path)).body.updatedAt;
    expect((await edit({ staffNote: "Secret draft" })).body.status).toBe("REQUESTED");
    const draft = await read();
    expect(draft).toMatchObject({ status: "REQUESTED", message: null, validUntil: null, totals: null, items: [{ unitPricePaise: null }] });
    expect(JSON.stringify(draft)).not.toMatch(/6000|Secret/);
    expect((await accept()).status).toBe(409);
    // Whoever sends it must have seen the newest prices.
    expect((await send(seen)).status).toBe(409);
    expect((await send()).status).toBe(200);
    expect(await db.notificationOutbox.count({ where: { template: "quote.sent", recipient: buyer.email } })).toBe(2);
  });

  it("needs a delivery charge and a day from today on, and keeps to the MRP", async () => {
    const { edit, send } = await sentQuote();
    await edit({ shippingPaise: null });
    expect((await send()).body.error.fields[0].path).toBe("shippingPaise");
    await edit({ validUntil: toDay(addDays(indiaDate(), -1)) });
    expect((await send()).body.error.fields[0].path).toBe("validUntil");
    const variant = (price: number) => (id: string) => [{ id, unitPricePaise: price, quantity: 20 }];
    const { variantId, edit: change } = await sentQuote();
    // The MRP is 100.00 with GST, so 84.75 without it.
    expect((await change({ items: variant(84_76)(variantId) })).body.error.fields[0].path).toBe("items.0.unitPricePaise");
    expect((await change({ items: variant(84_75)(variantId) })).status).toBe(200);
    expect((await change({ items: variant(10_00)(randomUUID()) })).status).toBe(400);
  });

  it("follows scope and permissions, and records who did what", async () => {
    const lead = await h.createStaff({ role: "manager", modules: ["quotes"] });
    const [member, stranger] = [await h.createStaff({ role: "staff", modules: ["quotes"], managerId: lead.id }), await h.createStaff({ role: "manager", modules: ["quotes"] })];
    const { id, path } = await sentQuote({ assignedStaffId: lead.id });
    expect((await stranger.client.get(path)).status).toBe(404);
    expect((await member.client.get(path)).status).toBe(404);
    expect((await stranger.client.post(`${path}/decline`, { reason: "No" })).status).toBe(404);
    expect((await lead.client.post(`${path}/assign`, { employeeId: stranger.publicId })).status).toBe(400);
    expect((await lead.client.post(`${path}/assign`, { employeeId: member.publicId })).body.assignee.id).toBe(member.publicId);
    expect((await member.client.get("/v1/admin/quotes?assigned=me")).body.data).toMatchObject([{ id }]);
    const { updatedAt } = (await member.client.get(path)).body;
    expect((await member.client.post(`${path}/send`, { updatedAt })).status).toBe(403);
    expect((await member.client.post(`${path}/decline`, { reason: "We stopped selling this" })).body.status).toBe("DECLINED");
    expect((await h.audit(id)).map(({ action }) => action)).toEqual(["quote.updated", "quote.sent", "quote.assigned", "quote.declined"]);
  });
});

describe("accepting a quote", () => {
  it("gives one order at the agreed prices, however often it is clicked", async () => {
    const { buyer, id, accept, product } = await sentQuote();
    const idempotencyKey = randomUUID();
    const [first, second] = await Promise.all([accept({ idempotencyKey }), accept({ idempotencyKey })]);
    expect([first.status, second.status], JSON.stringify([first.body, second.body])).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(first.body.window).toMatchObject({ provider: "local" });
    expect((await accept()).body.error.message).toBe("This quote has already been accepted.");

    expect(await orders(id)).toMatchObject([{ publicId: first.body.id, subtotalPaise: 1200_00, shippingPaise: 100_00, totalPaise: 1534_00, items: [{ unitPricePaise: 60_00, quantity: 20 }], payment: { amountPaise: 1534_00 } }]);
    expect((await db.stockReservation.findMany({ where: { level: { batch: { variantId: product.variant.id } } } })).reduce((sum, { quantity }) => sum + quantity, 0)).toBe(20);
    expect((await buyer.client.get(`/v1/store/quotes/${id}`)).body).toMatchObject({ status: "ACCEPTED", order: { id: first.body.id }, totals: { totalPaise: 1534_00 }, canAccept: false });
  });

  it("lets only one of two people in the business accept", async () => {
    const { business, id, accept } = await sentQuote();
    const colleague = await h.createCustomer();
    await db.organisationMember.create({ data: { organisationId: business.id, customerId: colleague.id, role: "BUYER", status: "ACTIVE" } });
    const results = await Promise.all([accept({ paymentMethod: "BANK_TRANSFER" }), accept({}, colleague)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await orders(id)).toHaveLength(1);
  });

  it("refuses another business, another total, missing stock and other ways to pay", async () => {
    const { id, accept, product } = await sentQuote();
    const other = await h.createOrganisation({ status: "APPROVED" });
    expect((await accept({}, other.owner)).status).toBe(404);
    expect((await other.owner.client.get(`/v1/store/quotes/${id}`)).status).toBe(404);
    expect((await other.owner.client.post(`/v1/store/quotes/${id}/decline`, { reason: null })).status).toBe(404);
    expect((await accept({}, await h.createCustomer())).status).toBe(403);
    expect((await accept({ expectedTotalPaise: 1_00 })).status).toBe(409);
    expect((await accept({ paymentMethod: "COD" })).status).toBe(400);
    await db.batch.updateMany({ where: { variantId: product.variant.id }, data: { status: "BLOCKED" } });
    expect((await accept()).status).toBe(409);
    expect(await orders(id)).toHaveLength(0);
    // A refused attempt does not use up the quote.
    await db.batch.updateMany({ where: { variantId: product.variant.id }, data: { status: "ACTIVE" } });
    expect((await accept()).status).toBe(200);
  });

  it("ends after the last day, before and after the job has run", async () => {
    const { buyer, id, accept } = await sentQuote();
    const yesterday = addDays(indiaDate(), -1);
    await db.quote.update({ where: { publicId: id }, data: { validUntil: indiaDate() } });
    await expireQuotes(db);
    expect((await buyer.client.get(`/v1/store/quotes/${id}`)).body.canAccept).toBe(true);
    await db.quote.update({ where: { publicId: id }, data: { validUntil: yesterday } });
    expect((await buyer.client.get(`/v1/store/quotes/${id}`)).body).toMatchObject({ status: "EXPIRED", canAccept: false });
    expect((await accept()).body.error.message).toContain("expired");
    await expireQuotes(db);
    expect((await db.quote.findUniqueOrThrow({ where: { publicId: id } })).status).toBe("EXPIRED");
    expect((await accept()).status).toBe(409);
  });

  it("can be declined with a reason that staff can read", async () => {
    const { buyer, id, accept, manager, path } = await sentQuote();
    expect((await buyer.client.post(`/v1/store/quotes/${id}/decline`, { reason: "Found it cheaper" })).body.status).toBe("DECLINED");
    expect((await manager.client.get(path)).body.buyerNote).toBe("Weekly order\n\nReason for declining: Found it cheaper");
    expect((await accept()).status).toBe(409);
  });
});
