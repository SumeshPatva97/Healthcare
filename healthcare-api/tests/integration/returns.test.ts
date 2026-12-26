import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeUnusedPhotos } from "../../src/modules/returns/photos.js";
import { returnUntil } from "../../src/modules/returns/rules.js";
import { findStockDifferences } from "../../src/modules/stock/stock.js";
import { createHarness } from "./support/harness.js";
import { deliver, deliveredOrder, paidOrder, placeOrder, send, setCompany } from "./support/orders.js";

const h = createHarness();
const { db } = h;
let admin: Awaited<ReturnType<typeof h.createStaff>>;
beforeAll(async () => {
  await setCompany(h);
  admin = await h.createStaff({ role: "admin" });
});
afterAll(h.close);

const PHOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a photo")]);
type Client = ReturnType<typeof h.client>;
type Order = { id: string; key: string | null; client: Client };
const page = ({ id, key }: Order, name: string) => `/v1/store/orders/${id}/${name}${key ? `?key=${key}` : ""}`;
const addPhoto = async (order: Order, file = PHOTO) => order.client.send("post", page(order, "return-photos"), file, { "Content-Type": "application/octet-stream" });
const photoOf = async (order: Order) => (await addPhoto(order)).body.id as string;

/** A product at 90.00 with one batch, and a delivered order of it from a guest. */
async function delivered(quantity = 2, stock = [20]) {
  const product = await h.createProduct({ status: "PUBLISHED" });
  const batches = [];
  for (const [index, units] of stock.entries()) batches.push(await h.createBatch(product.variant.id, { quantity: units, expiresInDays: 500 + index }));
  const order = await deliveredOrder(h, admin.client, [[product, quantity]]);
  const row = await db.order.findUniqueOrThrow({ where: { publicId: order.id }, include: { items: true } });
  expect(row.status).toBe("DELIVERED");
  return { order, row, product, batches, itemId: row.items[0]!.publicId };
}
const form = (itemId: string, quantity: number, photoIds: string[], extra: object = {}) => ({ reason: "DAMAGED", details: "The jar was broken", items: [{ itemId, quantity }], photoIds, destination: null, ...extra });
const ask = (order: Order, body: object) => order.client.post(page(order, "returns"), body);

async function approved(quantity = 2, stock = [20], needsPickup = true) {
  const base = await delivered(quantity, stock);
  const { body } = await ask(base.order, form(base.itemId, quantity, [await photoOf(base.order)]));
  const path = `/v1/admin/returns/${body.id}`;
  expect((await admin.client.post(`${path}/approve`, { note: "Sorry about this", needsPickup })).status).toBe(200);
  return { ...base, id: body.id as string, path };
}
const onHand = async (batch: { level: { id: bigint } }) => (await db.stockLevel.findUniqueOrThrow({ where: { id: batch.level.id } })).onHand;

describe("asking for a return", () => {
  it("needs a real photo of this order, taken before the last day", async () => {
    const { order, row, itemId } = await delivered();
    const other = await delivered();
    expect((await ask(order, form(itemId, 1, []))).body.error.fields[0].path).toBe("photoIds");
    expect((await ask(order, form(itemId, 1, [await photoOf(other.order)]))).body.error.fields[0].path).toBe("photoIds");
    expect((await addPhoto(order, Buffer.from("%PDF-1.7 test"))).body.error.fields[0].message).toBe("Use a JPEG or PNG photo.");
    // Neither another buyer nor a guest without the key gets near it.
    expect((await addPhoto({ ...order, client: other.order.client, key: other.order.key })).status).toBe(404);
    expect((await ask({ ...order, key: null }, form(itemId, 1, [randomUUID()]))).status).toBe(404);

    const photo = await photoOf(order);
    const days = (count: number) => db.order.update({ where: { id: row.id }, data: { deliveredAt: new Date(Date.now() - count * 86_400_000) } });
    await days(8);
    expect((await ask(order, form(itemId, 1, [photo]))).status).toBe(409);
    expect((await addPhoto(order)).status).toBe(409);
    await days(7);
    expect((await ask(order, form(itemId, 1, [photo]))).status).toBe(201);
    expect((await order.client.get(page(order, "returns"))).body.data).toMatchObject([{ status: "REQUESTED", photoCount: 1, items: [{ itemId, quantity: 1 }] }]);
    expect(await db.notificationOutbox.count({ where: { template: "return.requested", recipient: row.email } })).toBe(1);
  });

  it("ends at midnight in India", () => {
    // Delivered at 23:30 on 1 March in India.
    expect(returnUntil(new Date("2027-03-01T18:00:00Z"), 7).toISOString()).toBe("2027-03-08T18:29:59.999Z");
  });

  it("is only for delivered orders", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(product.variant.id);
    const order = await paidOrder(h, [[product, 1]]);
    expect((await addPhoto(order)).status).toBe(409);
  });

  it("never takes back more units than were ordered, also from two requests at once", async () => {
    const { order, itemId } = await delivered(3);
    expect((await ask(order, form(itemId, 4, [await photoOf(order)]))).body.error.fields[0].path).toBe("items.0.quantity");
    const [one, two] = [await photoOf(order), await photoOf(order)];
    const results = await Promise.all([ask(order, form(itemId, 2, [one])), ask(order, form(itemId, 2, [two]))]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 400]);

    // A refused return gives its units free again.
    const [first] = (await order.client.get(page(order, "returns"))).body.data;
    await admin.client.post(`/v1/admin/returns/${first.id}/reject`, { note: "The photo shows another product" });
    expect((await ask(order, form(itemId, 3, [await photoOf(order)]))).status).toBe(201);
  });

  it("makes one return from two clicks", async () => {
    const { order, itemId } = await delivered();
    const body = form(itemId, 1, [await photoOf(order)]);
    const [first, second] = await Promise.all([ask(order, body), ask(order, body)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).toBe(first.body.id);
    // The same photo is no evidence for something else.
    expect((await ask(order, { ...body, details: "Another problem" })).status).toBe(400);
  });

  it("keeps up to six unused photos, and removes them after a day", async () => {
    const { order, row, itemId } = await delivered();
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push(await photoOf(order));
    const kept = () => db.returnPhoto.findMany({ where: { orderId: row.id }, orderBy: { id: "asc" } });
    expect((await kept()).map(({ publicId }) => publicId)).toEqual(ids.slice(1));
    expect((await order.client.delete(page(order, `return-photos/${ids[1]}`))).status).toBe(204);
    expect((await ask(order, form(itemId, 1, [ids[2]!]))).status).toBe(201);
    expect((await order.client.delete(page(order, `return-photos/${ids[2]}`))).status).toBe(404);

    const before = await kept();
    await db.returnPhoto.updateMany({ where: { orderId: row.id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    await removeUnusedPhotos(h.services);
    expect((await kept()).map(({ publicId }) => publicId)).toEqual([ids[2]]);
    expect(before.map(({ storageKey }) => h.files.has(storageKey))).toEqual([true, false, false, false, false]);
  });
});

describe("deciding and inspecting", () => {
  it("puts sellable units back in the batches that were sent, and refunds once", async () => {
    // Five units: three from the batch that expires first, and two from the other.
    const { order, row, itemId, path, batches } = await approved(5, [3, 10]);
    const [early, late] = batches as [(typeof batches)[0], (typeof batches)[0]];
    expect([await onHand(early), await onHand(late)]).toEqual([0, 8]);
    const complete = (inspections: object[], refund: object = { items: [{ itemId, quantity: 5 }], shipping: false }) => admin.client.post(`${path}/complete`, { inspections, refund });
    const line = (batchNumber: string | undefined, sellable: number, discarded: number) => ({ itemId, batchNumber, sellable, discarded, note: null });

    expect((await complete([line(undefined, 5, 0)])).body.error.fields[0].path).toBe("inspections.0.batchNumber");
    expect((await complete([line("NOT-SENT", 5, 0)])).status).toBe(400);
    expect((await complete([line(early.batchNumber, 4, 0), line(late.batchNumber, 1, 0)])).status).toBe(400);
    expect((await complete([line(early.batchNumber, 3, 0)])).status).toBe(409);
    expect((await complete([])).status).toBe(409);
    const right = [line(early.batchNumber, 1, 2), line(late.batchNumber, 2, 0)];
    expect((await complete(right, { items: [{ itemId, quantity: 6 }], shipping: false })).body.error.fields[0].path).toBe("refund.items.0.quantity");
    // Every refusal above undid the stock as well.
    expect([await onHand(early), await onHand(late)]).toEqual([0, 8]);

    const results = await Promise.all([complete(right), complete(right)]);
    expect(results.map(({ status }) => status).sort(), JSON.stringify(results.map(({ body }) => body))).toEqual([200, 409]);
    const done = results.find(({ status }) => status === 200)!.body;
    expect(done).toMatchObject({ status: "COMPLETED", refunds: [{ amountPaise: 450_00, status: "APPROVED" }] });
    expect([await onHand(early), await onHand(late)]).toEqual([1, 10]);
    const own = batches.map(({ publicId }) => publicId);
    expect((await findStockDifferences(db)).filter(({ batch }) => own.includes(batch))).toEqual([]);
    expect(await db.stockMovement.findMany({ where: { type: "RETURN", levelId: { in: batches.map(({ level }) => level.id) } }, orderBy: { levelId: "asc" } })).toMatchObject([{ quantity: 1, reference: order.number, staffId: admin.id }, { quantity: 2 }]);
    expect(await db.creditNote.count({ where: { orderId: row.id } })).toBe(1);
  });

  it("refunds without an inspection when the goods do not have to come back", async () => {
    const { itemId, path, batches } = await approved(2, [20], false);
    const refund = { items: [{ itemId, quantity: 1 }], shipping: true };
    expect((await admin.client.post(`${path}/complete`, { inspections: [{ itemId, sellable: 2, discarded: 0, note: null }], refund })).status).toBe(409);
    // One unit at 90.00 and delivery at 60.00.
    expect((await admin.client.post(`${path}/complete`, { inspections: [], refund })).body.refunds).toMatchObject([{ amountPaise: 150_00 }]);
    expect(await onHand(batches[0]!)).toBe(18);
  });

  it("opens photos through a short link for one person, and records it", async () => {
    const { id, path } = await approved();
    const [photo] = (await admin.client.get(path)).body.photos;
    const link = await admin.client.post(`${path}/photos/${photo.id}/link`);
    const file = await admin.client.get(link.body.path);
    expect(file.headers["content-disposition"]).toMatch(/^attachment; .*photo-1\.jpg$/);
    const other = await h.createStaff({ role: "admin" });
    expect((await other.client.get(link.body.path)).status).toBe(403);
    expect((await admin.client.get(`${path}/photos/${photo.id}/content?expires=${Date.now() + 1000}&signature=${"0".repeat(64)}`)).status).toBe(403);
    expect((await h.audit(id)).map(({ action }) => action)).toEqual(["return.approved", "return.photo_opened"]);
  });

  it("keeps staff to their own orders, and their refunds to a second person", async () => {
    const lead = await h.createStaff({ role: "manager", modules: ["returns", "refunds"] });
    // Without the Refunds module this person has no refunds:create.
    const member = await h.createStaff({ role: "staff", modules: ["returns"], managerId: lead.id });
    const stranger = await h.createStaff({ role: "manager", modules: ["returns"] });
    const { row, itemId, path, id } = await approved(1);
    await db.order.update({ where: { id: row.id }, data: { assignedStaffId: lead.id } });
    const body = { inspections: [{ itemId, sellable: 0, discarded: 1, note: "Broken" }], refund: { items: [{ itemId, quantity: 1 }], shipping: false } };
    for (const person of [member, stranger]) {
      expect((await person.client.get(path)).status).toBe(404);
      expect((await person.client.post(`${path}/complete`, body)).status).toBe(404);
      expect((await person.client.get(`/v1/admin/returns?q=${row.number}`)).body.data).toEqual([]);
    }
    await db.order.update({ where: { id: row.id }, data: { assignedStaffId: member.id } });
    expect((await member.client.get(`/v1/admin/returns?q=${row.number}`)).body.data).toMatchObject([{ id }]);
    expect((await member.client.post(`${path}/reject`, { note: "No" })).status).toBe(403);
    // A small amount, but still not on their own.
    expect((await member.client.post(`${path}/complete`, body)).body).toMatchObject({ status: "COMPLETED", refunds: [{ amountPaise: 90_00, status: "REQUESTED" }] });
  });
});

describe("where the money goes", () => {
  const BANK = { kind: "BANK", name: "Asha Secretname", accountNumber: "918273645546", ifsc: "HDFC0004321" };
  const leaks = (value: unknown) => /918273645546|Secretname|HDFC0004321/.test(typeof value === "string" ? value : JSON.stringify(value, (_key, item: unknown) => (typeof item === "bigint" ? String(item) : item)));

  async function cashOrder() {
    const product = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(product.variant.id);
    const client = h.client("customer");
    const { body } = await placeOrder(client, [[product, 1]], { paymentMethod: "COD" });
    const order: Order = { id: body.id, key: body.key, client };
    const code = /^\d{6}/.exec(h.texts.at(-1)!.text)![0];
    expect((await client.post(page(order, "confirm-cod"), { code })).status).toBe(200);
    await send(admin.client, order.id);
    await deliver(admin.client, order.id);
    return { order, itemId: body.items[0].id as string };
  }

  it("asks for an account when nothing was paid online, and shows it nowhere", async () => {
    const { order, itemId } = await cashOrder();
    const photo = await photoOf(order);
    expect((await ask(order, form(itemId, 1, [photo]))).body.error.fields[0].path).toBe("destination");
    const asked = await ask(order, form(itemId, 1, [photo], { destination: BANK }));
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const { id } = asked.body;
    const path = `/v1/admin/returns/${id}`;
    const answers = [asked.body, (await order.client.get(page(order, "returns"))).body, (await admin.client.get(path)).body, (await admin.client.post(`${path}/approve`, { note: null, needsPickup: false })).body];
    const saved = await db.returnRequest.findUniqueOrThrow({ where: { publicId: id } });
    expect(saved.destinationEncrypted).toMatch(/^v1\./);
    const completed = await admin.client.post(`${path}/complete`, { inspections: [], refund: { items: [{ itemId, quantity: 1 }], shipping: false } });
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    answers.push(completed.body);

    // The refund keeps the only copy.
    expect((await db.returnRequest.findUniqueOrThrow({ where: { publicId: id }, include: { refunds: true } }))).toMatchObject({ destinationEncrypted: null, refunds: [{ method: "MANUAL", destinationEncrypted: saved.destinationEncrypted }] });
    expect(answers.filter(leaks)).toEqual([]);
    expect(leaks(saved)).toBe(false);
    expect((await h.audit(id)).filter(leaks)).toEqual([]);
    expect(await db.notificationOutbox.findMany({ where: { eventKey: { contains: order.id } } })).not.toSatisfy(leaks);
    expect(h.logs.filter(leaks)).toEqual([]);
  });

  it("forgets the account when the return is refused", async () => {
    const { order, itemId } = await cashOrder();
    const { id } = (await ask(order, form(itemId, 1, [await photoOf(order)], { destination: { kind: "UPI", upiId: "asha@bank" } }))).body;
    expect((await admin.client.post(`/v1/admin/returns/${id}/reject`, { note: "Not covered" })).status).toBe(200);
    expect((await db.returnRequest.findUniqueOrThrow({ where: { publicId: id } })).destinationEncrypted).toBeNull();
    expect((await admin.client.post(`/v1/admin/returns/${id}/approve`, { note: null, needsPickup: false })).status).toBe(409);
  });
});
