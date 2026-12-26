import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { notify, notifyStaff } from "../../src/modules/notifications/notify.js";
import { cleanOutbox, sendOutbox } from "../../src/modules/notifications/outbox.js";
import { accessKey } from "../../src/modules/orders/holder.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db, services } = h;

const newEmail = () => `buyer-${randomUUID()}@shop.test`;
const outbox = (recipient: string) => db.notificationOutbox.findMany({ where: { recipient }, orderBy: { id: "asc" } });
const dueNow = (recipient: string) => db.notificationOutbox.updateMany({ where: { recipient }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });

function createOrder(data: Partial<Prisma.OrderUncheckedCreateInput> = {}) {
  const mark = randomUUID();
  const address = { name: "Asha", phone: "+919876543210", line1: "1 Road", city: "Pune", stateCode: "27", pincode: "411001" };
  return db.order.create({
    data: {
      number: `HE-${mark.slice(0, 9)}`, reservationRef: mark, paymentMethod: "ONLINE", email: newEmail(), phone: "+919876543210", placeOfSupply: "27", taxIncluded: true,
      subtotalPaise: 123_450, taxPaise: 0, totalPaise: 123_450, status: "CONFIRMED", addresses: { create: { kind: "SHIPPING", ...address } }, ...data,
    },
  });
}

describe("saving a message", () => {
  it("saves and sends an event once, however often and however parallel it runs", async () => {
    const [order, email] = [await createOrder(), newEmail()];
    const event = () => db.$transaction((tx) => notify(tx, { template: "order.confirmed", about: { order: order.publicId }, to: { email } }));
    await Promise.all([event(), event(), event()]);
    await event();
    expect(await outbox(email)).toHaveLength(1);

    const results = await Promise.all([1, 2, 3].map(() => sendOutbox(services, { recipient: email })));
    expect(results.reduce((sum, { sent }) => sum + sent, 0)).toBe(1);
    expect((await sendOutbox(services, { recipient: email })).sent).toBe(0);
    expect(h.emails.filter(({ to }) => to === email)).toHaveLength(1);
    expect((await outbox(email))[0]).toMatchObject({ status: "SENT", attempts: 1 });
  });

  it("leaves no message behind when the event is undone", async () => {
    const email = newEmail();
    const undone = db.$transaction(async (tx) => {
      await notify(tx, { template: "order.confirmed", about: { order: randomUUID() }, to: { email } });
      throw new Error("undone");
    });
    await expect(undone).rejects.toThrow("undone");
    expect(await outbox(email)).toHaveLength(0);
  });

  it("writes to the team only when Settings has an address", async () => {
    const [order, email] = [await createOrder(), newEmail()];
    const message = { template: "staff.attention" as const, about: { order: order.publicId } };
    let rows = 0;
    // Undone at the end, because every test shares these settings.
    const trial = db.$transaction(async (tx) => {
      const { value } = await tx.setting.findUniqueOrThrow({ where: { key: "business" } });
      await tx.setting.update({ where: { key: "business" }, data: { value: { ...(value as object), email: "" } } });
      await notifyStaff(tx, message);
      expect(await tx.notificationOutbox.count({ where: { eventKey: `staff.attention:${order.publicId}` } })).toBe(0);
      await tx.setting.update({ where: { key: "business" }, data: { value: { ...(value as object), email } } });
      await notifyStaff(tx, message);
      rows = await tx.notificationOutbox.count({ where: { recipient: email } });
      throw new Error("undone");
    });
    await expect(trial).rejects.toThrow("undone");
    expect(rows).toBe(1);
  });
});

describe("what a message says", () => {
  const send = async (template: Parameters<typeof notify>[1]["template"], order: { publicId: string }, key?: string) => {
    const email = newEmail();
    await notify(db, { template, about: { order: order.publicId }, to: { email }, ...(key && { key }) });
    await sendOutbox(services, { recipient: email });
    return h.lastEmailTo(email)?.text;
  };

  it("gives a guest a link with a key, a customer a link to the account and the team a link to the admin panel", async () => {
    const [guests, customer] = [await createOrder(), await h.createCustomer({ name: "Ravi" })];
    const own = await createOrder({ customerId: customer.id });
    const text = await send("order.confirmed", guests);
    expect(text).toContain(`http://localhost:3000/orders/${guests.publicId}?key=${accessKey(h.keys, "order", guests.publicId)}`);
    expect(text).toContain("₹1,234.50");
    const ownText = await send("order.confirmed", own);
    expect(ownText).toContain("Hello Ravi");
    expect(ownText).toContain(`http://localhost:3000/account/orders/${own.publicId}`);
    expect(ownText).not.toContain("key=");
    expect(await send("staff.attention", guests)).toContain(`http://localhost:3001/orders/${guests.publicId}`);
  });

  it("uses the refund, return and transfer that the event was about", async () => {
    const order = await createOrder();
    const payment = await db.payment.create({ data: { orderId: order.id, method: "ONLINE", amountPaise: 123_450 } });
    const refund = (amountPaise: number) => db.refund.create({ data: { orderId: order.id, paymentId: payment.id, method: "MANUAL", status: "APPROVED", amountPaise, lines: [], reason: "Test" } });
    const [first] = [await refund(100_00), await refund(200_00)];
    expect(await send("refund.completed", order, first.publicId)).toContain("₹100 ");
    // The bank sent it back: the key is the provider's event, or the refund with something added.
    expect(await send("refund.details_needed", order, "evt_1")).toContain("₹200 ");
    expect(await send("refund.completed", order, `${first.publicId}:again`)).toContain("₹100 ");
    const request = await db.returnRequest.create({ data: { orderId: order.id, reason: "DAMAGED", details: "Broken", decisionNote: "The courier comes on Monday." } });
    expect(await send("return.approved", order, request.publicId)).toContain("The courier comes on Monday.");
    expect(await send("staff.new_return", order, request.publicId)).toContain(`/returns/${request.publicId}`);
    const transfer = await db.bankTransfer.create({ data: { orderId: order.id, reference: "UTR1", amountPaise: 1, status: "REJECTED", note: "No such transfer." } });
    expect(await send("order.transfer_rejected", order, transfer.publicId)).toContain("Reason: No such transfer.");
  });

  it("asks for a bank transfer only while the order still waits for it", async () => {
    const waiting = await createOrder({ status: "PENDING", paymentMethod: "BANK_TRANSFER", reservedUntil: new Date("2027-01-05T10:00:00Z") });
    expect(await send("order.awaiting_transfer", waiting)).toContain("by 5 January 2027");
    expect(await send("order.awaiting_transfer", await createOrder({ status: "CANCELLED" }))).toBeUndefined();
  });

  it("uses SMS only where there is a short text, without the rupee sign", async () => {
    const [order, email, phone] = [await createOrder(), newEmail(), `+9198${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`];
    for (const template of ["order.confirmed", "order.delivered"] as const) await notify(db, { template, about: { order: order.publicId }, to: { email, phone } });
    expect(await outbox(phone)).toHaveLength(1);
    await sendOutbox(services, { recipient: phone });
    expect(h.texts.find(({ to }) => to === phone)?.text).toBe(`Healtheasy: your order ${order.number} is confirmed. Total Rs 1,234.50. We will tell you when it is on its way.`);
  });
});

describe("a message that fails", () => {
  it("is tried again later and later, then shown to staff, without stopping the others", async () => {
    const [order, bad, good] = [await createOrder(), newEmail(), newEmail()];
    for (const email of [bad, good]) await notify(db, { template: "order.confirmed", about: { order: order.publicId }, to: { email } });
    const messenger = { ...services.messenger, email: async (message: { to: string; subject: string; text: string }) => {
      if (message.to === bad) throw new Error(`Mailbox ${bad} refused`);
      return services.messenger.email(message);
    } };
    const run = () => sendOutbox({ ...services, messenger }, { recipient: { in: [bad, good] } });
    expect(await run()).toEqual({ sent: 1, failed: 1 });
    const waits = [];
    for (let attempt = 1; attempt <= 5; attempt++) {
      const [row] = await outbox(bad);
      expect(row).toMatchObject({ status: "PENDING", attempts: attempt, lastError: "Mailbox [recipient] refused" });
      waits.push(Math.round((row!.nextAttemptAt.getTime() - Date.now()) / 60_000));
      expect((await run()).failed).toBe(0); // Not due yet.
      await dueNow(bad);
      await run();
    }
    expect(waits).toEqual([1, 5, 15, 60, 240]);
    expect((await outbox(bad))[0]).toMatchObject({ status: "FAILED", attempts: 6 });
    expect(h.logs.join("")).not.toContain(bad);

    const [manager, admin] = [await h.createStaff({ role: "manager", modules: ["notifications"] }), await h.createStaff({ role: "admin" })];
    const { publicId } = (await outbox(bad))[0]!;
    const list = await manager.client.get("/v1/admin/messages?status=FAILED&pageSize=100");
    expect(list.body.data.find(({ id }: { id: string }) => id === publicId)).toMatchObject({ label: "Order confirmed", recipient: "b***@shop.test" });
    expect(list.text).not.toContain(bad);
    expect((await manager.client.post(`/v1/admin/messages/${publicId}/retry`)).status).toBe(403);
    expect((await admin.client.post(`/v1/admin/messages/${publicId}/retry`)).body).toMatchObject({ status: "PENDING", attempts: 0 });
    expect((await admin.client.post(`/v1/admin/messages/${publicId}/retry`)).status).toBe(409);
    expect((await h.audit(publicId)).map(({ action }) => action)).toEqual(["message.retried"]);
    expect((await sendOutbox(services, { recipient: bad })).sent).toBe(1);
  });

  it("is dropped when its record is gone or its template unknown", async () => {
    const email = newEmail();
    await notify(db, { template: "order.confirmed", about: { order: randomUUID() }, to: { email } });
    await db.notificationOutbox.create({ data: { eventKey: randomUUID(), channel: "EMAIL", recipient: email, template: "old.template", data: {} } });
    expect(await sendOutbox(services, { recipient: email })).toEqual({ sent: 0, failed: 0 });
    expect((await outbox(email)).map(({ status }) => status)).toEqual(["SKIPPED", "SKIPPED"]);
  });
});

it("deletes finished and failed messages after 90 days, and keeps those still to send", async () => {
  const recipient = newEmail();
  const old = new Date(Date.now() - 91 * 86_400_000);
  const row = (status: "SENT" | "SKIPPED" | "FAILED" | "PENDING", createdAt: Date) => ({ eventKey: randomUUID(), channel: "EMAIL" as const, recipient, template: "order.confirmed", data: {}, status, createdAt });
  await db.notificationOutbox.createMany({ data: [row("SENT", old), row("SKIPPED", old), row("FAILED", old), row("PENDING", old), row("SENT", new Date())] });
  await cleanOutbox(db);
  expect((await outbox(recipient)).map(({ status }) => status)).toEqual(["PENDING", "SENT"]);
});

describe("message texts", () => {
  // Only this template is changed, because texts are shared by all tests.
  const path = "/v1/admin/message-templates/staff.new_quote/EMAIL";
  const text = { subject: "Quote {{number}}", body: "New: {{number}} from {{name}}", enabled: true, dltTemplateId: null };

  it("lets admins change, switch off and reset a text, and refuses unknown placeholders", async () => {
    const [admin, manager, business] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "manager", modules: ["notifications"] }), await h.createOrganisation({ status: "APPROVED" })];
    expect((await manager.client.get("/v1/admin/message-templates")).body.data.length).toBeGreaterThan(20);
    expect((await manager.client.put(path, text)).status).toBe(403);

    const refused = await admin.client.put(path, { ...text, body: "{{total}} {{number}}" });
    expect(refused.status).toBe(400);
    expect(refused.body.error.fields).toEqual([{ path: "body", message: "This message cannot use {{total}}." }]);
    expect((await admin.client.put(path, { ...text, subject: null })).body.error.fields[0].path).toBe("subject");
    expect((await admin.client.put(path.replace("EMAIL", "SMS"), text)).status).toBe(404);

    const quote = await db.quote.create({ data: { number: `HQ-${randomUUID().slice(0, 9)}`, organisationId: business.id, customerId: business.owner.id, address: {} } });
    const send = async () => {
      const email = newEmail();
      await notify(db, { template: "staff.new_quote", about: { quote: quote.publicId }, to: { email } });
      await sendOutbox(services, { recipient: email });
      return { mail: h.lastEmailTo(email), status: (await outbox(email))[0]!.status };
    };
    expect((await admin.client.put(path, text)).body.texts[0]).toMatchObject({ changed: true, body: text.body, default: { subject: "New quote request {{number}}" } });
    expect((await send()).mail).toMatchObject({ subject: `Quote ${quote.number}`, text: `New: ${quote.number} from ${business.legalName}` });
    await admin.client.put(path, { ...text, enabled: false });
    expect(await send()).toEqual({ mail: undefined, status: "SKIPPED" });
    expect((await admin.client.delete(path)).body.texts[0]).toMatchObject({ changed: false, enabled: true });
    expect((await send()).mail?.subject).toBe(`New quote request ${quote.number}`);
    const actions = (await h.audit("staff.new_quote:EMAIL")).map(({ action }) => action);
    expect(actions).toEqual(["message_template.changed", "message_template.changed", "message_template.reset"]);
  });
});
