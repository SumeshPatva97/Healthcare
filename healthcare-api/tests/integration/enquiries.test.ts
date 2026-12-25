import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
let count = 0;
const message = (extra: object = {}) => ({ kind: "CONTACT", name: "Asha", email: `asha${++count}@shop.test`, phone: "98765 43210", message: "Do you deliver on Sunday?", productId: null, website: "", ...extra });
const send = (body: object) => h.client("customer").post("/v1/store/enquiries", body);

describe("forms in the store", () => {
  it("saves a message, and one about a product only while it is on sale", async () => {
    const [onSale, draft] = [await h.createProduct({ status: "PUBLISHED" }), await h.createProduct()];
    const body = message({ kind: "PRODUCT", productId: onSale.publicId });
    expect((await send(body)).status).toBe(202);
    expect(await db.enquiry.findFirst({ where: { email: (body as unknown as { email: string }).email } })).toMatchObject({ kind: "PRODUCT", productId: onSale.id, phone: "+919876543210" });
    expect((await send(message({ kind: "PRODUCT", productId: draft.publicId }))).status).toBe(404);
    expect((await send(message({ kind: "PRODUCT" }))).body.error.fields[0].path).toBe("productId");
  });

  it("quietly drops what programs send, and limits one address", async () => {
    const spam = message({ website: "http://spam.example" }) as { email: string };
    expect((await send(spam)).status).toBe(202);
    expect(await db.enquiry.count({ where: { email: spam.email } })).toBe(0);
    const same = message();
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await send(same)).status);
    expect(results).toEqual([202, 202, 202, 202, 202, 429]);
  });
});

describe("the inbox", () => {
  it("shows each employee only the messages they may see", async () => {
    const [manager, otherManager] = [await h.createStaff({ role: "manager", modules: ["leads"] }), await h.createStaff({ role: "manager", modules: ["leads"] })];
    const member = await h.createStaff({ role: "staff", modules: ["leads"], managerId: manager.id });
    const body = message() as unknown as { email: string };
    await send(body);
    const list = async (person: typeof manager) => (await person.client.get(`/v1/admin/enquiries?q=${body.email}`)).body.data as { id: string }[];
    const [row] = await list(manager);
    const path = `/v1/admin/enquiries/${row!.id}`;
    expect(await list(member)).toHaveLength(0);
    expect((await member.client.patch(path, { answered: true })).status).toBe(404);
    expect((await member.client.post(`${path}/assign`, { employeeId: member.publicId })).status).toBe(403);

    expect((await manager.client.post(`${path}/assign`, { employeeId: otherManager.publicId })).status).toBe(400);
    expect((await manager.client.post(`${path}/assign`, { employeeId: member.publicId })).body.assignee.id).toBe(member.publicId);
    expect(await list(member)).toHaveLength(1);
    expect(await list(otherManager)).toHaveLength(0);
    expect((await member.client.patch(path, { answered: true })).body.answeredAt).not.toBeNull();
    expect((await member.client.get(`/v1/admin/enquiries?status=OPEN&q=${body.email}`)).body.data).toHaveLength(0);
    // The history must not repeat what the person wrote or who they are.
    expect(JSON.stringify((await h.audit(row!.id)).map(({ changes }) => changes))).not.toMatch(/asha|Sunday|98765/i);
  });
});

describe("delivery check", () => {
  const check = async (pincode: string) => (await h.client("customer").get(`/v1/store/delivery-check?pincode=${pincode}`)).body;

  it("answers for a PIN code, and does not guess when the delivery company is down", async () => {
    expect(await check("411001")).toEqual({ status: "DELIVERABLE", minDays: 2, maxDays: 3 });
    expect((await check("900056")).status).toBe("NOT_DELIVERABLE");
    expect((await check("012345")).error.fields[0].path).toBe("pincode");
    h.services.courier.estimate = async () => { throw new Error("down"); };
    expect(await check("411001")).toEqual({ status: "UNKNOWN", minDays: null, maxDays: null });
  });
});

it("removes messages, reviews and the wishlist when personal details are deleted", async () => {
  const [admin, customer, product] = [await h.createStaff({ role: "admin" }), await h.createCustomer(), await h.createProduct({ status: "PUBLISHED" })];
  await send(message({ email: customer.email }));
  await db.wishlistItem.create({ data: { customerId: customer.id, productId: product.id } });
  await db.productReview.create({ data: { customerId: customer.id, productId: product.id, authorName: "Asha", rating: 5, body: "Good", status: "APPROVED" } });
  const request = await db.dataRequest.create({ data: { customerId: customer.id, type: "DELETION", dueAt: new Date() } });
  expect((await admin.client.patch(`/v1/admin/privacy-requests/${request.publicId}`, { status: "COMPLETED", resolution: "Done." })).status).toBe(200);
  const where = { customerId: customer.id };
  expect([await db.enquiry.count({ where: { email: customer.email } }), await db.wishlistItem.count({ where }), await db.productReview.count({ where })]).toEqual([0, 0, 0]);
});
