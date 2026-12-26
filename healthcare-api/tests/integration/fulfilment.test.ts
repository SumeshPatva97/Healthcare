import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signLocalCourierMessage } from "../../src/lib/courier.js";
import { createHarness } from "./support/harness.js";
import { BENGALURU, deliver, deliveredOrder, paidOrder, placeOrder, send, setCompany } from "./support/orders.js";

const shop = createHarness();
const { db, services } = shop;
type Staff = Awaited<ReturnType<typeof shop.createStaff>>;
let admin: Staff, second: Staff;

async function product({ quantity = 50, retailPaise = 118_00, taxBasisPoints = 1800 } = {}) {
  const row = await shop.createProduct({ status: "PUBLISHED", mrpPaise: retailPaise, retailPaise, taxBasisPoints });
  const batch = await shop.createBatch(row.variant.id, { quantity, mrpPaise: retailPaise });
  return { ...row, batch, level: () => db.stockLevel.findUniqueOrThrow({ where: { id: batch.level.id } }) };
}
const load = (id: string) =>
  db.order.findUniqueOrThrow({ where: { publicId: id }, include: { payment: true, refunds: { include: { creditNote: { include: { lines: true } } } }, invoice: { include: { lines: true } }, creditNotes: true, shipments: true, items: true } });
const invoiceNumber = async (id: string) => Number((await load(id)).invoice!.number.split("/")[2]);

beforeAll(async () => {
  await setCompany(shop);
  [admin, second] = [await shop.createStaff({ role: "admin" }), await shop.createStaff({ role: "admin" })];
});
afterAll(shop.close);

describe("dispatch", () => {
  it("takes the stock out, writes the invoice and tells the buyer, once", async () => {
    const item = await product();
    const order = await paidOrder(shop, [[item, 3]]);
    const answers = await Promise.all([send(admin.client, order.id), send(second.client, order.id)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await item.level()).toMatchObject({ onHand: 47, reserved: 0 });
    const saved = await load(order.id);
    expect(saved).toMatchObject({ status: "DISPATCHED", shipments: [{ provider: "local", trackingNumber: `TEST-${order.number}` }] });
    const moves = await db.stockMovement.findMany({ where: { levelId: item.batch.level.id, type: "SALE" } });
    expect(moves).toMatchObject([{ quantity: -3, reference: order.number, staffId: expect.anything() }]);
    expect(await db.notificationOutbox.count({ where: { eventKey: `order.dispatched:${order.id}` } })).toBe(2);
  });

  it("splits GST by the place of supply: CGST and SGST inside the state, IGST outside", async () => {
    const item = await product();
    const [near, far] = [await paidOrder(shop, [[item, 2]]), await paidOrder(shop, [[item, 2]], { shipping: BENGALURU })];
    for (const { id } of [near, far]) await send(admin.client, id);
    // ₹236 of goods and ₹60 of delivery, GST included.
    const [inside, outside] = [(await load(near.id)).invoice!, (await load(far.id)).invoice!];
    expect(inside).toMatchObject({ interState: false, igstPaise: 0, totalPaise: 296_00 });
    expect(inside.cgstPaise).toBe(inside.sgstPaise);
    expect(outside).toMatchObject({ interState: true, cgstPaise: 0, sgstPaise: 0, igstPaise: inside.cgstPaise * 2, totalPaise: 296_00, placeOfSupply: "29" });
    expect(inside.lines).toHaveLength(2);
    for (const invoice of [inside, outside]) expect(invoice.lines.reduce((sum, line) => sum + line.taxablePaise + line.cgstPaise + line.sgstPaise + line.igstPaise, 0)).toBe(296_00);
  });

  it("gives every invoice the next number, also when many are sent at once and one of them fails", async () => {
    const item = await product();
    const orders = [];
    for (let index = 0; index < 6; index++) orders.push(await paidOrder(shop, [[item, 1]]));
    // This one fails after the check, because its held stock is gone.
    const broken = await paidOrder(shop, [[item, 1]]);
    await db.stockReservation.updateMany({ where: { reference: broken.id }, data: { status: "RELEASED" } });
    const answers = await Promise.all([...orders, broken].map(({ id }) => send(admin.client, id)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 200, 409]);
    const numbers = await Promise.all(orders.map(({ id }) => invoiceNumber(id)));
    expect(new Set(numbers).size).toBe(6);
    // Continuous over the whole database, including what other tests sent. Tests of figures add invoices with made-up numbers, which do not count.
    const all = (await db.invoice.findMany({ where: { number: { startsWith: "HE/" } }, select: { number: true } })).map(({ number }) => Number(number.split("/")[2]));
    expect(all.length).toBeGreaterThanOrEqual(6);
    expect(all.sort((a, b) => a - b)).toEqual(all.map((_, index) => index + 1));
    await db.stockReservation.updateMany({ where: { reference: broken.id }, data: { status: "CONFIRMED" } });
  });

  it("does not send a batch that was blocked after the order, until other batches are chosen", async () => {
    const item = await product({ quantity: 5 });
    const order = await paidOrder(shop, [[item, 2]]);
    await db.batch.update({ where: { id: item.batch.id }, data: { status: "BLOCKED" } });
    expect((await admin.client.get(`/v1/admin/orders/${order.id}`)).body).toMatchObject({ can: { dispatch: false }, picking: [{ problem: "This batch is blocked." }] });
    expect((await send(admin.client, order.id)).status).toBe(409);
    expect((await admin.client.post(`/v1/admin/orders/${order.id}/reallocate`)).status).toBe(409);
    const other = await shop.createBatch(item.variant.id, { quantity: 5, mrpPaise: 118_00 });
    const changed = await admin.client.post(`/v1/admin/orders/${order.id}/reallocate`);
    expect(changed.body.picking).toMatchObject([{ batchNumber: other.batchNumber, quantity: 2, problem: null }]);
    expect((await send(admin.client, order.id)).status).toBe(200);
    expect(await item.level()).toMatchObject({ onHand: 5, reserved: 0 });
  });

  it("does not keep a booking when the order could not be sent", async () => {
    const order = await paidOrder(shop, [[await product(), 1]]);
    const { book, cancel } = services.courier;
    const cancelled: string[] = [];
    services.courier.book = async (parcel) => {
      await admin.client.post(`/v1/admin/orders/${order.id}/cancel`, { reason: "Buyer called" });
      return book(parcel);
    };
    services.courier.cancel = async (id) => void cancelled.push(id);
    const answer = await send(second.client, order.id);
    Object.assign(services.courier, { book, cancel });
    expect(answer.status).toBe(409);
    expect(cancelled).toEqual([`local_${order.number}`]);
    expect(await load(order.id)).toMatchObject({ status: "CANCELLED", invoice: null, shipments: [] });
  });
});

describe("steps of an order", () => {
  it("allows only permitted steps", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
    for (const path of ["cancel", "delivered", "dispatch", "reallocate", "undelivered"]) {
      const body = { cancel: { reason: "x" }, dispatch: { courier: true }, undelivered: { items: [{ itemId: randomUUID(), sellable: 1, discarded: 0 }] } }[path];
      expect((await admin.client.post(`/v1/admin/orders/${order.id}/${path}`, body ?? {})).status).toBe(409);
    }
    expect((await order.client.post(`/v1/store/orders/${order.id}/cancel?key=${order.key}`, { reason: "" })).status).toBe(409);
    expect((await load(order.id)).status).toBe("DELIVERED");
  });

  it("cancelling a paid order gives the stock back and starts the refund", async () => {
    const item = await product();
    const order = await paidOrder(shop, [[item, 2]]);
    const { body } = await order.client.post(`/v1/store/orders/${order.id}/cancel?key=${order.key}`, { reason: "Ordered by mistake" });
    expect(body).toMatchObject({ status: "CANCELLED", refundedPaise: order.totalPaise, refunds: [{ status: "APPROVED", amountPaise: order.totalPaise }] });
    expect(await item.level()).toMatchObject({ onHand: 50, reserved: 0 });
    expect(await db.creditNote.count({ where: { order: { publicId: order.id } } })).toBe(0);
  });

  it("a payment and a cancellation at the same moment never leave money without an answer", async () => {
    for (let round = 0; round < 4; round++) {
      const guest = shop.client("customer");
      const { body: order } = await placeOrder(guest, [[await product(), 1]]);
      await Promise.all([guest.post(`/v1/store/test-payments/${order.window.providerOrderId}`), guest.post(`/v1/store/orders/${order.id}/cancel?key=${order.key}`, { reason: "" })]);
      expect(await load(order.id)).toMatchObject({ status: "CANCELLED", payment: { status: "PAID", refundedPaise: order.totalPaise } });
    }
  });
});

describe("courier messages", () => {
  const tell = (body: object, signature?: string) => {
    const text = JSON.stringify(body);
    return shop.client("customer").send("post", "/v1/webhooks/courier", text, { "Content-Type": "application/octet-stream", "X-Local-Signature": signature ?? signLocalCourierMessage(shop.keys, Buffer.from(text)) });
  };
  it("move the order, once, and only with the right signature", async () => {
    const order = await paidOrder(shop, [[await product(), 1]]);
    await send(admin.client, order.id);
    const message = (status: string, minutes: number) => ({ eventId: randomUUID(), shipmentId: `local_${order.number}`, status, place: "Pune", occurredAt: new Date(Date.now() + minutes * 60_000).toISOString() });
    const delivered = message("DELIVERED", 10);
    expect((await tell(delivered, "0".repeat(64))).status).toBe(401);
    await tell(message("OUT_FOR_DELIVERY", 5));
    // An older message that arrives late does not take the parcel back.
    await tell(message("IN_TRANSIT", 1));
    expect((await load(order.id)).shipments[0]!.status).toBe("OUT_FOR_DELIVERY");
    await Promise.all([tell(delivered), tell(delivered)]);
    expect(await load(order.id)).toMatchObject({ status: "DELIVERED", deliveredAt: new Date(delivered.occurredAt) });
    expect(await db.shipmentEvent.count({ where: { shipment: { order: { publicId: order.id } } } })).toBe(3);
  });

  it("do not deliver a parcel that has already come back, when an older message arrives late", async () => {
    const order = await paidOrder(shop, [[await product(), 1]]);
    await send(admin.client, order.id);
    const message = (status: string, minutes: number) => ({ eventId: randomUUID(), shipmentId: `local_${order.number}`, status, place: null, occurredAt: new Date(Date.now() + minutes * 60_000).toISOString() });
    await tell(message("RETURNED", 10));
    await tell(message("DELIVERED", 5));
    expect(await load(order.id)).toMatchObject({ status: "DISPATCHED", attention: expect.stringContaining("brought the parcel back"), shipments: [{ status: "RETURNED" }] });
  });

  it("an undelivered parcel goes back to stock, with a credit note for the whole invoice", async () => {
    const item = await product();
    const order = await paidOrder(shop, [[item, 3]]);
    const { body } = await send(admin.client, order.id);
    const bad = await admin.client.post(`/v1/admin/orders/${order.id}/undelivered`, { items: [{ itemId: body.items[0].id, sellable: 3, discarded: 1 }] });
    expect(bad.status).toBe(409);
    const back = await admin.client.post(`/v1/admin/orders/${order.id}/undelivered`, { items: [{ itemId: body.items[0].id, sellable: 2, discarded: 1 }] });
    expect(back.body.status).toBe("UNDELIVERED");
    expect(await item.level()).toMatchObject({ onHand: 49, reserved: 0 });
    const saved = await load(order.id);
    expect(saved.creditNotes[0]!.totalPaise).toBe(saved.invoice!.totalPaise);
    expect(saved.payment!.refundedPaise).toBe(order.totalPaise);
  });
});

describe("refunds", () => {
  const ask = (staff: Staff, id: string, body: object) => staff.client.post(`/v1/admin/orders/${id}/refunds`, { reason: "Damaged in transit", ...body });

  it("never go above what was paid, also when two people ask at once", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
    const answers = await Promise.all([ask(admin, order.id, { amountPaise: 100_00 }), ask(second, order.id, { amountPaise: 100_00 })]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await ask(admin, order.id, { amountPaise: order.totalPaise })).status).toBe(409);
    expect((await load(order.id)).payment!.refundedPaise).toBe(100_00);
  });

  it("given in full while the parcel was on its way do not stop it from being taken back", async () => {
    const item = await product();
    const order = await paidOrder(shop, [[item, 1]]);
    const { body } = await send(admin.client, order.id);
    expect((await ask(admin, order.id, { amountPaise: order.totalPaise })).status).toBe(201);
    const back = await admin.client.post(`/v1/admin/orders/${order.id}/undelivered`, { items: [{ itemId: body.items[0].id, sellable: 1, discarded: 0 }] });
    expect(back.body.status, JSON.stringify(back.body)).toBe("UNDELIVERED");
    expect((await item.level()).onHand).toBe(50);
    expect((await load(order.id)).creditNotes).toHaveLength(1);
  });

  it("of a cancelled order can be started again after one was refused", async () => {
    const order = await paidOrder(shop, [[await product({ retailPaise: 3000_00 }), 1]]);
    const { body } = await admin.client.post(`/v1/admin/orders/${order.id}/cancel`, { reason: "Buyer called" });
    expect(body.refunds).toMatchObject([{ status: "REQUESTED" }]);
    await second.client.post(`/v1/admin/refunds/${body.refunds[0].id}/reject`, { note: "Wrong button" });
    expect((await admin.client.get(`/v1/admin/orders/${order.id}`)).body.can.refund).toBe(true);
    expect((await ask(admin, order.id, { amountPaise: order.totalPaise })).body).toMatchObject({ status: "REQUESTED", amountPaise: order.totalPaise });
  });

  it("of a single paisa still get a credit note", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product({ retailPaise: 1180_00 }), 1]]);
    expect((await ask(admin, order.id, { amountPaise: 6 })).status).toBe(201);
    // The GST so far now rounds up to 2 paise, which is more than this refund.
    expect((await ask(admin, order.id, { amountPaise: 1 })).status).toBe(201);
    expect((await ask(admin, order.id, { amountPaise: 1000_00 })).status).toBe(201);
    expect((await ask(admin, order.id, { amountPaise: order.totalPaise - 1000_07 })).status).toBe(201);
    const { invoice, creditNotes } = await load(order.id);
    expect(creditNotes.reduce((sum, note) => sum + note.cgstPaise, 0)).toBe(invoice!.cgstPaise);
  });

  it("the database itself refuses more than was paid", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
    await expect(db.payment.update({ where: { orderId: (await load(order.id)).id }, data: { refundedPaise: order.totalPaise + 1 } })).rejects.toThrow();
  });

  it("credit notes for parts add up to exactly the invoice, tax included", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product({ retailPaise: 99_99, taxBasisPoints: 1200 }), 3], [await product({ retailPaise: 33_33 }), 1]]);
    const { body } = await admin.client.get(`/v1/admin/orders/${order.id}`);
    const [first] = body.items;
    for (let unit = 0; unit < 2; unit++) expect((await ask(admin, order.id, { items: [{ itemId: first.id, quantity: 1 }] })).status).toBe(201);
    expect((await ask(admin, order.id, { items: [{ itemId: first.id, quantity: 2 }] })).status).toBe(409);
    expect((await ask(admin, order.id, { amountPaise: 12_34 })).status).toBe(201);
    const { body: left } = await admin.client.get(`/v1/admin/orders/${order.id}`);
    expect((await ask(admin, order.id, { amountPaise: left.refundablePaise })).status).toBe(201);
    const { invoice, creditNotes } = await load(order.id);
    for (const field of ["taxablePaise", "cgstPaise", "sgstPaise", "igstPaise", "totalPaise"] as const) {
      expect(creditNotes.reduce((sum, note) => sum + note[field], 0)).toBe(invoice![field]);
    }
    expect((await ask(admin, order.id, { amountPaise: 1 })).status).toBe(409);
  });

  it("above the limit wait for a different person, and cannot be split to stay below it", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product({ retailPaise: 3000_00 }), 1]]);
    expect((await ask(admin, order.id, { amountPaise: 1500_00 })).body.status).toBe("APPROVED");
    const { body: refund } = await ask(admin, order.id, { amountPaise: 1500_00 });
    expect(refund.status).toBe("REQUESTED");
    expect((await load(order.id)).creditNotes).toHaveLength(1);
    expect((await admin.client.post(`/v1/admin/refunds/${refund.id}/approve`, { note: "me" })).status).toBe(403);
    const answers = await Promise.all([1, 2].map(() => second.client.post(`/v1/admin/refunds/${refund.id}/approve`, { note: "" })));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await load(order.id)).creditNotes).toHaveLength(2);
    expect((await shop.audit(refund.id)).map(({ action }) => action)).toEqual(["refund.requested", "refund.approved"]);
  });

  it("a refused request gives the amount back", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product({ retailPaise: 3000_00 }), 1]]);
    const { body: refund } = await ask(admin, order.id, { amountPaise: 2500_00 });
    await second.client.post(`/v1/admin/refunds/${refund.id}/reject`, { note: "Not agreed" });
    const saved = await load(order.id);
    expect(saved.payment!.refundedPaise).toBe(0);
    expect(saved.creditNotes).toHaveLength(0);
  });

  it("of a cash order are paid by hand, and the bank details disappear afterwards", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]], { paymentMethod: "COD" });
    const code = /^(\d{6})/.exec(shop.texts.findLast(({ text }) => text.includes(order.number))!.text)![1];
    await guest.post(`/v1/store/orders/${order.id}/confirm-cod?key=${order.key}`, { code });
    await send(admin.client, order.id);
    await deliver(admin.client, order.id);
    expect((await load(order.id)).payment!.status).toBe("PAID");
    const { body: refund } = await ask(admin, order.id, { amountPaise: 50_00 });
    expect(refund).toMatchObject({ method: "MANUAL", hasDestination: false });

    const upiId = `asha${randomUUID().slice(0, 6)}@okbank`;
    const { body: seen } = await guest.post(`/v1/store/orders/${order.id}/refund-details?key=${order.key}`, { destination: { kind: "UPI", upiId } });
    expect(JSON.stringify(seen)).not.toContain(upiId);
    expect((await db.refund.findUniqueOrThrow({ where: { publicId: refund.id } })).destinationEncrypted).not.toContain(upiId);
    expect((await admin.client.get(`/v1/admin/refunds/${refund.id}/destination`)).body).toEqual({ kind: "UPI", upiId });
    const manager = await shop.createStaff({ role: "staff", modules: ["refunds", "orders"] });
    expect((await manager.client.get(`/v1/admin/refunds/${refund.id}/destination`)).status).toBe(403);
    expect((await admin.client.post(`/v1/admin/refunds/${refund.id}/paid`, { reference: "UTR123456" })).body).toMatchObject({ status: "COMPLETED", hasDestination: false });
    expect((await admin.client.get(`/v1/admin/refunds/${refund.id}/destination`)).status).toBe(404);
    expect(JSON.stringify((await shop.audit(refund.id)).map(({ changes }) => changes))).not.toContain(upiId);
    expect(shop.logs.join()).not.toContain(upiId);
  });
});

describe("who sees which order", () => {
  it("staff see their own, managers their team's and unassigned ones, and nobody changes others", async () => {
    const manager = await shop.createStaff({ role: "manager", modules: ["orders", "invoices", "refunds"] });
    const own = await shop.createStaff({ role: "staff", modules: ["orders", "invoices", "refunds"], managerId: manager.id });
    const other = await shop.createStaff({ role: "staff", modules: ["orders", "invoices", "refunds"] });
    const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
    const status = async (staff: Staff) => (await staff.client.get(`/v1/admin/orders/${order.id}`)).status;
    expect([await status(manager), await status(own), await status(other)]).toEqual([200, 404, 404]);
    expect((await manager.client.post(`/v1/admin/orders/${order.id}/assign`, { employeeId: own.publicId })).status).toBe(200);
    expect([await status(manager), await status(own), await status(other)]).toEqual([200, 200, 404]);
    const { invoice } = await load(order.id);
    expect((await own.client.get(`/v1/admin/invoices/${invoice!.publicId}`)).status).toBe(200);
    expect((await other.client.get(`/v1/admin/invoices/${invoice!.publicId}`)).status).toBe(404);
    expect((await other.client.post(`/v1/admin/orders/${order.id}/notes`, { body: "x" })).status).toBe(404);
    expect((await ask404(other, order.id)).status).toBe(404);
    expect((await own.client.get("/v1/admin/orders")).body.data.map(({ id }: { id: string }) => id)).toEqual([order.id]);
  });
  const ask404 = (staff: Staff, id: string) => staff.client.post(`/v1/admin/orders/${id}/refunds`, { reason: "x", amountPaise: 100 });

  it("only people with the export right get the file, and it holds the invoice", async () => {
    const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
    const { invoice } = await load(order.id);
    const day = invoice!.issuedOn.toISOString().slice(0, 10);
    const path = `/v1/admin/invoices/export?from=${day}&to=${day}&kind=INVOICES`;
    const manager = await shop.createStaff({ role: "manager", modules: ["invoices"] });
    expect((await manager.client.get(path)).status).toBe(403);
    const file = await admin.client.get(path);
    expect(file.headers["content-type"]).toContain("text/csv");
    expect(file.text.split("\r\n").filter((line) => line.includes(invoice!.number))).toHaveLength(2);
  });
});

it("a delivered product can be reviewed by its buyer, and by nobody else", async () => {
  const item = await product();
  const [buyer, other] = [await shop.createCustomer(), await shop.createCustomer()];
  await deliveredOrder(shop, admin.client, [[item, 1]], { client: buyer.client });
  const { hasReceived } = await import("../../src/modules/reviews/verified-buyer.js");
  expect([await hasReceived(db, buyer.id, item.id), await hasReceived(db, other.id, item.id)]).toEqual([true, false]);
});

it("the application cannot change or delete an invoice", async () => {
  const order = await deliveredOrder(shop, admin.client, [[await product(), 1]]);
  const { invoice } = await load(order.id);
  await expect(db.invoice.update({ where: { id: invoice!.id }, data: { totalPaise: 1 } })).rejects.toThrow();
  await expect(db.invoice.delete({ where: { id: invoice!.id } })).rejects.toThrow();
  await expect(db.order.delete({ where: { publicId: order.id } })).rejects.toThrow();
});

it("a recall lists the orders that were sent the batch and those that still wait", async () => {
  const item = await product();
  const [sent, waiting] = [await deliveredOrder(shop, admin.client, [[item, 2]]), await paidOrder(shop, [[item, 1]])];
  await paidOrder(shop, [[await product(), 1]]);
  const { body: recalled } = await admin.client.post("/v1/admin/recalls", { batchId: item.batch.publicId, reason: "Lab result" });
  expect(recalled.status).toBe("RECALLED");
  const recall = await db.recall.findFirstOrThrow({ where: { batchId: item.batch.id } });
  const { body } = await admin.client.get(`/v1/admin/recalls/${recall.publicId}/orders`);
  expect(body.data.map(({ id, sent: gone, quantity }: { id: string; sent: boolean; quantity: number }) => [id, gone, quantity])).toEqual([[waiting.id, false, 1], [sent.id, true, 2]]);
});

it("a person with an open order cannot be deleted yet, and orders survive the deletion", async () => {
  const buyer = await shop.createCustomer();
  const order = await paidOrder(shop, [[await product(), 1]], { client: buyer.client });
  const request = await db.dataRequest.create({ data: { customerId: buyer.id, type: "DELETION", dueAt: new Date() } });
  const finish = () => admin.client.patch(`/v1/admin/privacy-requests/${request.publicId}`, { status: "COMPLETED", resolution: "Done" });
  expect((await finish()).status).toBe(409);
  await send(admin.client, order.id);
  await deliver(admin.client, order.id);
  expect((await finish()).status).toBe(200);
  expect((await load(order.id)).invoice).not.toBeNull();
});
