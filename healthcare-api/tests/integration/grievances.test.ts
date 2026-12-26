import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { sendOutbox } from "../../src/modules/notifications/outbox.js";
import { createHarness } from "./support/harness.js";
import { SHIP_TO } from "./support/orders.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
const HOUR = 3_600_000;

type Client = ReturnType<typeof h.client>;
const complaint = (extra: object = {}) => ({ category: "DELIVERY", subject: "Late parcel", message: "My parcel is a week late.", name: "Asha", email: `asha-${randomUUID()}@shop.test`, phone: null, orderNumber: null, website: "", ...extra });
async function send(client: Client = h.client("customer"), extra: object = {}) {
  const body = complaint(extra);
  const response = await client.post("/v1/store/grievances", body);
  expect(response.status).toBe(201);
  const { id, number, key } = response.body as { id: string; number: string; key: string | null };
  return { id, number, key, email: body.email, path: `/v1/store/grievances/${id}`, admin: `/v1/admin/grievances/${id}` };
}

describe("a guest's complaint", () => {
  it("is received with its deadlines, and opens only with the key from the link", async () => {
    const { id, number, key, path, email } = await send();
    const row = await db.grievance.findUniqueOrThrow({ where: { publicId: id } });
    expect(row.acknowledgeBy.getTime() - row.createdAt.getTime()).toBeLessThan(48 * HOUR + 60_000);
    expect((row.resolveBy.getTime() - row.createdAt.getTime()) / (24 * HOUR)).toBeLessThan(31.1);

    const guest = h.client("customer");
    expect((await guest.get(`${path}?key=${key}`)).body).toMatchObject({ number, status: "OPEN", messages: [{ fromTeam: false, body: "My parcel is a week late." }] });
    const other = await send();
    const customer = await h.createCustomer();
    for (const response of [await guest.get(path), await guest.get(`${path}?key=wrong`), await guest.get(`${path}?key=${other.key}`), await customer.client.get(path)]) {
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
    expect((await guest.post(`${path}/messages?key=wrong`, { message: "Hello" })).status).toBe(404);

    await sendOutbox(h.services, { recipient: email });
    expect(h.lastEmailTo(email)?.text).toContain(`http://localhost:3000/complaints/${id}?key=${key}`);
  });

  it("does not link an order that a guest names, and drops what programs send", async () => {
    const { id } = await send(undefined, { orderNumber: "HE-1234-5678" });
    expect(await db.grievance.findUniqueOrThrow({ where: { publicId: id }, include: { messages: true } })).toMatchObject({ orderId: null, messages: [{ body: "Order number: HE-1234-5678\n\nMy parcel is a week late." }] });
    const spam = await send(undefined, { website: "http://spam.example" });
    expect(await db.grievance.count({ where: { publicId: spam.id } })).toBe(0);
  });

  it("limits one address", async () => {
    const same = complaint();
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await h.client("customer").post("/v1/store/grievances", same)).status);
    expect(results).toEqual([201, 201, 201, 201, 201, 429]);
  });
});

it("links a customer's own order only, and lists only their own complaints", async () => {
  const [customer, other] = [await h.createCustomer(), await h.createCustomer()];
  const mark = randomUUID();
  const order = await db.order.create({
    data: {
      addresses: SHIP_TO,
      number: `HE-${mark.slice(0, 9).toUpperCase()}`, reservationRef: mark, customerId: customer.id, paymentMethod: "ONLINE", email: customer.email, phone: "+919876543210",
      placeOfSupply: "27", taxIncluded: true, subtotalPaise: 100, taxPaise: 0, totalPaise: 100,
    },
  });
  const [own, stranger] = [await send(customer.client, { orderNumber: order.number }), await send(other.client, { orderNumber: order.number })];
  expect(own.key).toBeNull();
  expect((await customer.client.get(own.path)).body.order).toEqual({ id: order.publicId, number: order.number });
  expect((await other.client.get(stranger.path)).body).toMatchObject({ order: null, messages: [{ body: expect.stringContaining(order.number) }] });
  expect((await other.client.get(own.path)).status).toBe(404);
  expect((await customer.client.get("/v1/store/grievances")).body).toMatchObject({ data: [{ id: own.id }], meta: { total: 1 } });
  expect((await h.client("customer").get("/v1/store/grievances")).status).toBe(401);
});

describe("answering", () => {
  it("acknowledges with the first public answer, hides notes from the store and opens again after a reply", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const { id, key, path, admin: adminPath, email } = await send();
    const store = async () => (await h.client("customer").get(`${path}?key=${key}`)).body;

    const noted = await admin.client.post(`${adminPath}/messages`, { body: "Secret remark", internal: true });
    expect(noted.body).toMatchObject({ status: "OPEN", acknowledgedAt: null, messages: [{}, { internal: true, staff: "Test admin" }] });
    expect(JSON.stringify(await store())).not.toMatch(/Secret remark|Test admin/);
    expect(await db.notificationOutbox.count({ where: { recipient: email } })).toBe(1);

    expect((await admin.client.post(`${adminPath}/messages`, { body: "We are looking for it.", internal: false })).body.status).toBe("ACKNOWLEDGED");
    const first = await store();
    expect(first).toMatchObject({ status: "ACKNOWLEDGED", messages: [{ fromTeam: false }, { fromTeam: true, body: "We are looking for it." }] });

    expect((await admin.client.post(`${adminPath}/resolve`, { body: "It has arrived." })).body.status).toBe("RESOLVED");
    expect((await admin.client.post(`${adminPath}/resolve`, { body: "Again" })).status).toBe(409);
    expect((await store()).resolvedAt).not.toBeNull();

    // Opened again long after the first month: the new deadline must be in the future.
    await db.grievance.update({ where: { publicId: id }, data: { resolveBy: new Date(Date.now() - HOUR) } });
    const reply = await h.client("customer").post(`${path}/messages?key=${key}`, { message: "It is broken." });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ status: "OPEN", resolvedAt: null, acknowledgedAt: first.acknowledgedAt });
    expect((await admin.client.get(adminPath)).body).toMatchObject({ overdue: null, status: "OPEN" });

    const messages = await db.notificationOutbox.findMany({ where: { recipient: email }, orderBy: { id: "asc" } });
    expect(messages.map(({ template }) => template)).toEqual(["grievance.received", "grievance.reply", "grievance.resolved"]);
    const log = await h.audit(id);
    expect(log.map(({ action }) => action)).toEqual(["grievance.note_added", "grievance.answered", "grievance.resolved"]);
    expect(JSON.stringify(log.map(({ changes }) => changes))).not.toMatch(/Secret|looking|arrived/);
  });

  it("shows staff and managers only the complaints in their scope", async () => {
    const [manager, otherManager] = [await h.createStaff({ role: "manager", modules: ["complaints"] }), await h.createStaff({ role: "manager", modules: ["complaints"] })];
    const member = await h.createStaff({ role: "staff", modules: ["complaints"], managerId: manager.id });
    const outsider = await h.createStaff({ role: "manager" });
    const { number, admin: path, id } = await send();
    const count = async ({ client }: { client: Client }, query = "") => (await client.get(`/v1/admin/grievances?q=${number}${query}`)).body.meta.total;

    expect([await count(manager), await count(member), (await outsider.client.get(path)).status]).toEqual([1, 0, 403]);
    for (const response of [await member.client.get(path), await member.client.post(`${path}/messages`, { body: "Hi", internal: true }), await member.client.post(`${path}/resolve`, { body: "Hi" })]) expect(response.status).toBe(404);
    expect((await manager.client.post(`${path}/assign`, { employeeId: otherManager.publicId })).status).toBe(400);
    expect((await member.client.post(`${path}/assign`, { employeeId: member.publicId })).status).toBe(403);
    expect((await manager.client.post(`${path}/assign`, { employeeId: member.publicId })).body.assignee.id).toBe(member.publicId);
    expect([await count(member, "&assigned=me"), await count(manager, "&assigned=none"), await count(otherManager)]).toEqual([1, 0, 0]);
    expect((await otherManager.client.get(path)).status).toBe(404);
    expect((await member.client.post(`${path}/messages`, { body: "Hi", internal: false })).status).toBe(200);
    expect((await h.audit(id)).map(({ action }) => action)).toEqual(["grievance.assigned", "grievance.answered"]);
  });

  it("puts the most urgent first and finds overdue ones", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const subject = `Order of ${randomUUID()}`;
    const make = async (data: object) => {
      const { id } = await send(undefined, { subject });
      await db.grievance.update({ where: { publicId: id }, data });
      return id;
    };
    const [past, now] = [new Date(Date.now() - HOUR), new Date()];
    const settled = await make({ status: "RESOLVED", acknowledgedAt: now, resolvedAt: now, resolveBy: past });
    const answered = await make({ status: "ACKNOWLEDGED", acknowledgedAt: now });
    const late = await make({ status: "ACKNOWLEDGED", acknowledgedAt: now, resolveBy: past });
    const unanswered = await make({ acknowledgeBy: past });
    const list = async (query = "") => (await admin.client.get(`/v1/admin/grievances?q=${subject}${query}`)).body.data.map(({ id, overdue }: { id: string; overdue: string | null }) => [id, overdue]);
    expect(await list()).toEqual([[unanswered, "ANSWER"], [late, "SETTLE"], [answered, null], [settled, null]]);
    expect(await list("&overdue=true")).toEqual([[unanswered, "ANSWER"], [late, "SETTLE"]]);
  });
});

it("shows contact details in the store without bank details", async () => {
  const { body } = await h.client("customer").get("/v1/store/support");
  expect(Object.keys(body).sort()).toEqual(["email", "grievanceOfficer", "legalName", "phone"]);
});
