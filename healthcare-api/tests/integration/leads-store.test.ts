import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { sendFollowUpReminders } from "../../src/modules/leads/leads.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
let count = 0;
type Message = { kind: string; name: string; email: string; phone: string | null; message: string; productId: string | null; website: string };
const newPhone = () => `9${String(Date.now()).slice(-6)}${String(++count).padStart(3, "0")}`;
const message = (extra: Partial<Message> = {}): Message => ({ kind: "CONTACT", name: "Asha", email: `asha${++count}-${randomUUID().slice(0, 8)}@shop.test`, phone: newPhone(), message: "Do you deliver on Sunday?", productId: null, website: "", ...extra });
const send = (body: object) => h.client("customer").post("/v1/store/enquiries", body);
const leadsOf = (email: string) => db.lead.findMany({ where: { email }, include: { activities: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" } });
const messagesAbout = (lead: { publicId: string }) => db.notificationOutbox.findMany({ where: { eventKey: { contains: lead.publicId } }, orderBy: { id: "asc" } });

/** Changes one group of settings for a test and puts it back. */
async function withSetting(key: string, change: object, work: () => Promise<void>) {
  const { value } = await db.setting.findUniqueOrThrow({ where: { key } });
  await db.setting.update({ where: { key }, data: { value: { ...(value as object), ...change } } });
  try {
    await work();
  } finally {
    await db.setting.update({ where: { key }, data: { value: value as object } });
  }
}

describe("forms in the store", () => {
  it("makes a lead of a message, and takes one about a product only while it is on sale", async () => {
    const [onSale, draft] = [await h.createProduct({ status: "PUBLISHED" }), await h.createProduct()];
    const phone = newPhone();
    const body = message({ kind: "PRODUCT", productId: onSale.publicId, phone: `${phone.slice(0, 5)} ${phone.slice(5)}` });
    expect((await send(body)).status).toBe(202);
    const [lead] = await leadsOf(body.email);
    expect(lead).toMatchObject({ source: "PRODUCT_FORM", status: "NEW", productId: onSale.id, phone: `+91${phone}`, activities: [{ type: "CREATED", body: body.message, data: { product: onSale.name } }] });
    expect(lead!.waitingSince).not.toBeNull();
    expect((await send(message({ kind: "PRODUCT", productId: draft.publicId }))).status).toBe(404);
    expect((await send(message({ kind: "PRODUCT" }))).body.error.fields[0].path).toBe("productId");
  });

  it("quietly drops what programs send, and limits one address", async () => {
    const spam = message({ website: "http://spam.example" });
    expect((await send(spam)).status).toBe(202);
    expect(await leadsOf(spam.email)).toHaveLength(0);
    const same = message();
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await send(same)).status);
    expect(results).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it("joins the open lead of the same email or phone, and keeps what staff corrected", async () => {
    const first = message({ name: "A" });
    await send(first);
    await db.lead.updateMany({ where: { email: first.email }, data: { name: "Asha Rao", status: "CONTACTED", waitingSince: null } });

    await send(message({ email: first.email, phone: null, kind: "FEEDBACK", message: "Thank you" }));
    const other = message({ phone: first.phone, name: "Ravi", message: "Same phone" });
    await send(other);
    expect(await leadsOf(other.email)).toHaveLength(0);
    const leads = await leadsOf(first.email);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ name: "Asha Rao", status: "CONTACTED", source: "CONTACT_FORM" });
    expect(leads[0]!.waitingSince).not.toBeNull();
    // Someone else may use the same phone, so staff see what was typed each time.
    expect(leads[0]!.activities.map(({ type, body, data }) => [type, body, (data as { name: string }).name])).toEqual([["CREATED", first.message, "A"], ["MESSAGE", "Thank you", "Asha"], ["MESSAGE", "Same phone", "Ravi"]]);
  });

  it("makes one lead of messages that arrive together, and a new one after a lead was closed", async () => {
    const body = message();
    expect((await Promise.all([send(body), send(body), send(body)])).map(({ status }) => status)).toEqual([202, 202, 202]);
    const [lead, ...more] = await leadsOf(body.email);
    expect(more).toHaveLength(0);
    expect(lead!.activities).toHaveLength(3);
    await db.lead.update({ where: { id: lead!.id }, data: { status: "LOST" } });
    await send(body);
    expect((await leadsOf(body.email)).map(({ status }) => status)).toEqual(["LOST", "NEW"]);
  });

  it("tells the team about a new lead, and its owner about later messages", async () => {
    await withSetting("business", { email: "team@healtheasy.test" }, async () => {
      const body = message();
      await send(body);
      const [lead] = await leadsOf(body.email);
      expect(await messagesAbout(lead!)).toMatchObject([{ template: "staff.lead_message", recipient: "team@healtheasy.test" }]);
      const owner = await h.createStaff({ role: "staff", modules: ["leads"] });
      await db.lead.update({ where: { id: lead!.id }, data: { assignedStaffId: owner.id } });
      await send(body);
      expect((await messagesAbout(lead!)).map(({ recipient }) => recipient)).toEqual(["team@healtheasy.test", owner.email]);
    });
  });
});

describe("business applications", () => {
  // Only one approved business may use a GSTIN, and other test files approve the usual one.
  const GSTIN = "24AAPFU0939F1Z1";
  const apply = (person: Awaited<ReturnType<typeof h.createCustomer>>, contactPhone: string) =>
    person.client.post("/v1/store/business-applications", { legalName: "Rao Stores", gstin: GSTIN, businessType: "RETAILER", contactName: "Asha Rao", contactPhone });

  it("joins the applicant's lead, and approval wins it", async () => {
    const customer = await h.createCustomer();
    const body = message({ email: customer.email });
    await send(body);
    const answer = await apply(customer, newPhone());
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    const organisation = await db.organisation.findUniqueOrThrow({ where: { publicId: answer.body.id } });
    const [lead, ...more] = await leadsOf(customer.email);
    expect(more).toHaveLength(0);
    expect(lead).toMatchObject({ source: "CONTACT_FORM", company: "Rao Stores", organisationId: organisation.id, customerId: customer.id });

    await db.organisationDocument.create({ data: { organisationId: organisation.id, kind: "GST_CERTIFICATE", fileName: "gst.pdf", mimeType: "application/pdf", sizeBytes: 1, sha256: "a".repeat(64), storageKey: randomUUID() } });
    const admin = await h.createStaff({ role: "admin" });
    const { version } = (await admin.client.get(`/v1/admin/organisations/${answer.body.id}`)).body;
    expect((await admin.client.post(`/v1/admin/organisations/${answer.body.id}/approve`, { version })).status).toBe(200);
    const [won] = await leadsOf(customer.email);
    expect(won).toMatchObject({ status: "CONVERTED", waitingSince: null, organisationId: organisation.id });
    expect(won!.activities.map(({ type }) => type)).toEqual(["CREATED", "MESSAGE", "CONVERTED"]);
  });
});

describe("newsletter", () => {
  const signUp = async () => {
    const email = message().email;
    await h.client("customer").post("/v1/store/newsletter", { email, consent: true });
    // The email also holds the link to stop, which comes second.
    const token = /token=(\S+)/.exec(h.lastEmailTo(email)!.text)![1];
    return { email, confirm: () => h.client("customer").post("/v1/store/newsletter/confirm", { token }) };
  };

  it("makes a lead only when the setting is on, and only once", async () => {
    const quiet = await signUp();
    expect((await quiet.confirm()).status).toBe(204);
    expect(await leadsOf(quiet.email)).toHaveLength(0);
    await withSetting("leads", { fromNewsletter: true }, async () => {
      const wanted = await signUp();
      await wanted.confirm();
      await wanted.confirm();
      expect(await leadsOf(wanted.email)).toMatchObject([{ source: "NEWSLETTER", activities: [{ type: "CREATED" }] }]);
    });
  });
});

describe("reminders", () => {
  it("reach the owner once when they are due, and again after the reminder was moved", async () => {
    const owner = await h.createStaff({ role: "staff", modules: ["leads"] });
    const lead = await db.lead.create({ data: { source: "PHONE", name: "Asha", email: message().email, assignedStaffId: owner.id, followUpAt: new Date(Date.now() + 60_000), followUpNote: "Call back" } });
    await sendFollowUpReminders(db);
    expect(await messagesAbout(lead)).toHaveLength(0);
    const move = (minutes: number) => db.lead.update({ where: { id: lead.id }, data: { followUpAt: new Date(Date.now() + minutes * 60_000), followUpRemindedAt: null } });
    await move(-5);
    await Promise.all([sendFollowUpReminders(db), sendFollowUpReminders(db)]);
    expect(await messagesAbout(lead)).toMatchObject([{ template: "staff.lead_reminder", recipient: owner.email }]);
    await move(-1);
    await sendFollowUpReminders(db);
    expect(await messagesAbout(lead)).toHaveLength(2);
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

it("removes leads, reviews, the wishlist and the newsletter sign-up when personal details are deleted", async () => {
  const [admin, customer, product] = [await h.createStaff({ role: "admin" }), await h.createCustomer(), await h.createProduct({ status: "PUBLISHED" })];
  await send(message({ email: customer.email }));
  await db.wishlistItem.create({ data: { customerId: customer.id, productId: product.id } });
  await db.productReview.create({ data: { customerId: customer.id, productId: product.id, authorName: "Asha", rating: 5, body: "Good", status: "APPROVED" } });
  await db.newsletterSubscriber.create({ data: { email: customer.email, status: "CONFIRMED", consentVersion: "draft-1", confirmedAt: new Date() } });
  const request = await db.dataRequest.create({ data: { customerId: customer.id, type: "DELETION", dueAt: new Date() } });
  expect((await admin.client.patch(`/v1/admin/privacy-requests/${request.publicId}`, { status: "COMPLETED", resolution: "Done." })).status).toBe(200);
  const where = { customerId: customer.id };
  expect([await db.lead.count({ where: { email: customer.email } }), await db.wishlistItem.count({ where }), await db.productReview.count({ where })]).toEqual([0, 0, 0]);
  expect(await db.newsletterSubscriber.count({ where: { email: customer.email } })).toBe(0);
});
