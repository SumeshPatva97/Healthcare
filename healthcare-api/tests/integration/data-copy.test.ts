import { randomUUID } from "node:crypto";
import readXlsxFile from "read-excel-file/node";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, PASSWORD } from "./support/harness.js";
import { deliveredOrder, placeOrder, setCompany } from "./support/orders.js";

const h = createHarness();
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
type Customer = Awaited<ReturnType<typeof h.createCustomer>>;
let admin: Staff;
beforeAll(async () => {
  await setCompany(h);
  admin = await h.createStaff({ role: "admin" });
  await db.staffUser.update({ where: { id: admin.id }, data: { name: "Employee Hiddenname" } });
});
afterAll(h.close);

const ask = (customer: { id: bigint }, type: "ACCESS" | "DELETION" = "ACCESS") => db.dataRequest.create({ data: { customerId: customer.id, type, dueAt: new Date(Date.now() + 86_400_000) } });
const pathOf = ({ publicId }: { publicId: string }, format = "xlsx") => `/v1/admin/privacy-requests/${publicId}/copy?format=${format}`;

/** Downloads the Excel file and reads it back: rows by sheet, each row by column heading. */
async function sheetsOf(customer: Customer) {
  const { client } = admin;
  const file = await request(h.app)
    .get(pathOf(await ask(customer)))
    .set({ "X-Internal-Key": h.services.config.internalApiKey, "X-Client-IP": client.ip, Cookie: [...client.cookies].map(([name, value]) => `${name}=${value}`).join("; ") })
    .buffer(true)
    .parse((res, done) => {
      const parts: Buffer[] = [];
      res.on("data", (part: Buffer) => parts.push(part));
      res.on("end", () => done(null, Buffer.concat(parts)));
    });
  expect(file.status).toBe(200);
  const sheets = await readXlsxFile(file.body as Buffer);
  return Object.fromEntries(sheets.map(({ sheet, data: [head = [], ...rows] }) => [sheet, rows.map((row) => Object.fromEntries(head.map((name, index) => [String(name), row[index]])))]));
}

const enquiry = (extra: object) => ({ kind: "CONTACT", name: "Asha", email: `x-${randomUUID()}@shop.test`, phone: null, message: "Hello", productId: null, website: "", ...extra });
const complaint = (extra: object) => ({ category: "OTHER", subject: "A subject", message: "A message", name: "Asha", email: `x-${randomUUID()}@shop.test`, phone: null, orderNumber: null, website: "", ...extra });

describe("who may make the file", () => {
  it("needs the permission of the page, for every role", async () => {
    const request = await ask(await h.createCustomer());
    const answers: Record<string, number> = {};
    for (const role of ["superadmin", "admin", "manager", "staff"] as const) {
      const { client } = await h.createStaff({ role, modules: ["customers"], twoFactor: true });
      answers[role] = (await client.get(pathOf(request))).status;
    }
    expect(answers).toEqual({ superadmin: 200, admin: 200, manager: 403, staff: 403 });
    expect((await h.client("staff").get(pathOf(request))).status).toBe(401);
  });

  it("works only for an open request for a copy, of someone who still has an account", async () => {
    const [customer, gone] = [await h.createCustomer(), await h.createCustomer()];
    expect((await admin.client.get(pathOf(await ask(customer, "DELETION")))).status).toBe(409);
    expect((await admin.client.get(pathOf({ publicId: randomUUID() }))).status).toBe(404);
    const [closed, late] = [await ask(customer), await ask(gone)];
    await admin.client.patch(`/v1/admin/privacy-requests/${closed.publicId}`, { status: "COMPLETED", resolution: "Sent" });
    await admin.client.patch(`/v1/admin/privacy-requests/${(await ask(gone, "DELETION")).publicId}`, { status: "COMPLETED", resolution: "Done" });
    for (const row of [closed, late]) expect((await admin.client.get(pathOf(row))).status).toBe(409);
    expect(await db.auditLog.count({ where: { action: "privacy_request.copy_made", entityId: { in: [closed.publicId, late.publicId] } } })).toBe(0);
  });

  it("records every file, without personal details in the log or the name of the file", async () => {
    const customer = await h.createCustomer();
    const row = await ask(customer);
    const file = await admin.client.get(pathOf(row, "csv"));
    expect(file.text).toContain(customer.email);
    expect(file.headers["content-disposition"]).toBe(`attachment; filename="healtheasy-data-copy-${row.publicId.slice(0, 8)}.csv"`);
    const entries = await h.audit(row.publicId);
    expect(entries).toMatchObject([{ actorId: admin.publicId, action: "privacy_request.copy_made", entityType: "privacy_request", changes: { customer: customer.publicId, format: "csv" } }]);
    expect(JSON.stringify(entries[0]!.changes)).not.toContain(customer.email);
  });
});

describe("what is in the file", () => {
  it("holds what the person gave us, and nothing that is internal or secret", async () => {
    const customer = await h.createCustomer({ name: "Asha Rao" });
    const own = { customerId: customer.id };
    await db.customer.update({ where: { id: customer.id }, data: { phone: "+919811111111" } });
    await db.customerAddress.create({ data: { ...own, name: "Asha Rao", phone: "+919811111111", line1: "7 Lake Road", city: "Pune", stateCode: "27", pincode: "411001", isDefault: true } });
    await customer.client.put("/v1/store/account/consents", { marketingEmail: true, marketingSms: false });
    await db.newsletterSubscriber.create({ data: { email: customer.email, status: "CONFIRMED", consentVersion: "draft-1", confirmedAt: new Date() } });

    // A business with another member, whose details must stay out.
    const business = await h.createOrganisation({ status: "APPROVED" });
    await db.organisation.update({ where: { id: business.id }, data: { contactName: "Colleague Contactname", contactPhone: "+919822222222" } });
    await db.organisationMember.create({ data: { ...own, organisationId: business.id, role: "BUYER", status: "INVITED" } });
    const product = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(product.variant.id);
    await db.quote.create({
      data: {
        ...own, organisationId: business.id, number: `HQ-${randomUUID().slice(0, 9)}`, buyerNote: "Quote for the clinic", staffNote: "INTERNAL quote",
        address: { name: "Asha Rao", phone: "+919811111111", line1: "9 Clinic Lane", line2: null, city: "Pune", stateCode: "27", pincode: "411001" },
        items: { create: { variantId: product.variant.id, quantity: 3, listPricePaise: 1, unitPricePaise: 1 } },
      },
    });

    // An order with everything staff can add to it.
    const order = await deliveredOrder(h, admin.client, [[product, 2]], { client: customer.client, note: "Ring the bell" });
    const row = await db.order.update({ where: { publicId: order.id }, data: { attention: "INTERNAL attention" }, include: { payment: true, items: true } });
    await admin.client.post(`/v1/admin/orders/${order.id}/notes`, { body: "INTERNAL order note" });
    await db.returnRequest.create({
      data: { orderId: row.id, reason: "DAMAGED", details: "The jar was broken", status: "APPROVED", decisionNote: "Sorry about this", destinationEncrypted: "SECRET-destination", items: { create: { orderItemId: row.items[0]!.id, quantity: 1 } } },
    });
    await db.refund.create({
      data: {
        orderId: row.id, paymentId: row.payment!.id, method: "MANUAL", status: "APPROVED", amountPaise: 12_345, lines: [], reason: "INTERNAL reason", decisionNote: "INTERNAL decision",
        requestedById: admin.id, destinationEncrypted: "SECRET-destination", reference: "SECRET-reference",
      },
    });

    const sent = (await customer.client.post("/v1/store/grievances", complaint({ message: "My parcel is late", orderNumber: order.number }))).body;
    await admin.client.post(`/v1/admin/grievances/${sent.id}/messages`, { body: "We are looking into it", internal: false });
    await admin.client.post(`/v1/admin/grievances/${sent.id}/messages`, { body: "INTERNAL complaint note", internal: true });
    await db.productReview.create({ data: { ...own, productId: product.id, authorName: "Asha R", rating: 4, title: "Nice", body: "Tastes good", status: "REJECTED", note: "INTERNAL review note", moderatorId: admin.id } });
    await db.wishlistItem.create({ data: { ...own, productId: product.id } });
    await h.client("customer").post("/v1/store/enquiries", enquiry({ email: customer.email, message: "Do you sell to clinics?" }));
    const lead = await db.lead.findFirstOrThrow({ where: { email: customer.email } });
    await admin.client.post(`/v1/admin/leads/${lead.publicId}/notes`, { body: "INTERNAL lead note" });
    await db.lead.update({ where: { id: lead.id }, data: { lostReason: "INTERNAL lost", followUpNote: "INTERNAL follow-up" } });

    const file = await sheetsOf(customer);
    const profile = Object.fromEntries(file.Profile!.map(({ Detail, Value }) => [String(Detail), Value]));
    expect(profile).toMatchObject({ Name: "Asha Rao", Email: customer.email, Phone: "+919811111111", "Phone confirmed": "No", Newsletter: "Confirmed" });
    expect(file.Addresses).toMatchObject([{ Address: "7 Lake Road", City: "Pune", State: "Maharashtra", "PIN code": "411001", "Main address": "Yes" }]);
    expect(file.Consents).toMatchObject([{ For: "Marketing email", Agreed: "Yes", "Given in": "Account" }]);
    expect(file.Businesses).toMatchObject([{ Business: business.legalName, "Your role": "Buyer", "Your membership": "Invited" }]);
    expect(file.Orders).toMatchObject([{ Order: order.number, Status: "Delivered", "Payment method": "Online", "Your note": "Ring the bell", "Delivery address": expect.stringContaining("12 MG Road, Pune, Maharashtra 411001"), Total: order.totalPaise / 100 }]);
    expect(file["Products ordered"]).toMatchObject([{ Order: order.number, Product: product.name, Quantity: 2, Price: 90 }]);
    expect(file.Payments).toMatchObject([{ Order: order.number, Method: "Online", Status: "Paid", Amount: order.totalPaise / 100 }]);
    expect(file.Returns).toMatchObject([{ Order: order.number, Products: `1 x ${product.name}`, "What you wrote": "The jar was broken", "Our answer": "Sorry about this" }]);
    expect(file.Refunds).toMatchObject([{ Order: order.number, Status: "Approved", Amount: 123.45 }]);
    expect(file.Quotes).toMatchObject([{ "Your note": "Quote for the clinic", "Delivery address": expect.stringContaining("9 Clinic Lane") }]);
    expect(file.Complaints).toMatchObject([{ Complaint: sent.number, Subject: "A subject" }]);
    expect(file["Complaint messages"]!.map(({ From, Message }) => [From, Message])).toEqual([["You", "My parcel is late"], ["Healtheasy", "We are looking into it"]]);
    expect(file.Reviews).toMatchObject([{ Product: product.name, Stars: 4, Review: "Tastes good" }]);
    expect(file.Wishlist).toMatchObject([{ Product: product.name }]);
    expect(file.Enquiries).toMatchObject([{ How: "Contact form", Email: customer.email }]);
    expect(file["Enquiry messages"]!.map(({ Message }) => Message)).toEqual(["Do you sell to clinics?"]);

    const everything = JSON.stringify(file);
    const saved = await db.customer.findUniqueOrThrow({ where: { id: customer.id }, include: { sessions: true } });
    const payment = row.payment!;
    for (const secret of [
      "INTERNAL", "SECRET", "Hiddenname", admin.email, "Colleague", "+919822222222", business.owner.email, PASSWORD, saved.passwordHash!, saved.sessions[0]!.tokenHash, customer.client.ip,
      payment.providerOrderId!, payment.providerPaymentId!,
    ]) {
      expect(everything, secret).not.toContain(secret);
    }
  });

  it("finds messages sent without logging in by email, as the deletion does, but nothing of another customer", async () => {
    const [customer, other] = [await h.createCustomer(), await h.createCustomer({ name: "Someone Else" })];
    const phone = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    await h.client("customer").post("/v1/store/grievances", complaint({ email: customer.email, message: "Sent as a guest" }));
    await h.client("customer").post("/v1/store/enquiries", enquiry({ email: customer.email, phone, message: "First question" }));
    // The same phone, so it joins that lead, but someone else wrote it.
    await h.client("customer").post("/v1/store/enquiries", enquiry({ phone, name: "Someone Else", message: "OTHERS question" }));
    // Another account typed this person's address.
    await other.client.post("/v1/store/grievances", complaint({ email: customer.email, message: "OTHERS complaint" }));
    const lead = { source: "PHONE" as const, name: "Someone Else", email: customer.email };
    await db.lead.create({ data: { ...lead, customerId: other.id, company: "OTHERS company" } });
    await db.customerAddress.create({ data: { customerId: other.id, name: "Someone Else", phone: "+919833333333", line1: "OTHERS road", city: "Pune", stateCode: "27", pincode: "411001" } });
    const product = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(product.variant.id);
    const theirs = await placeOrder(other.client, [[product, 1]], { note: "OTHERS order" });
    // An order placed without an account stays out: the deletion does not count it as this person's either.
    const guest = await placeOrder(h.client("customer"), [[product, 1]], { email: customer.email });
    expect([theirs.status, guest.status]).toEqual([201, 201]);

    const file = await sheetsOf(customer);
    expect(file["Complaint messages"]!.map(({ Message }) => Message)).toEqual(["Sent as a guest"]);
    expect(file["Enquiry messages"]!.map(({ Message }) => Message)).toEqual(["First question", expect.stringContaining("Left out")]);
    expect(file.Enquiries).toHaveLength(1);
    expect(file.Orders).toEqual([]);
    expect(JSON.stringify(file)).not.toMatch(/OTHERS|Someone Else|\+919833333333/);
    expect(JSON.stringify(file)).not.toContain(other.email);
  });
});
