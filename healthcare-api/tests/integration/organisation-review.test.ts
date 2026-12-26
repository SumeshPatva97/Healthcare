import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { cleanLogins } from "../../src/modules/identity/clean-up.js";
import { cleanOutbox, sendOutbox } from "../../src/modules/notifications/outbox.js";
import { createHarness } from "./support/harness.js";
import { SHIP_TO } from "./support/orders.js";

const h = createHarness();
afterAll(h.close);
type Client = ReturnType<typeof h.client>;
/** Approves what the page shows at this moment. */
const approve = async (client: Client, id: string) => {
  const path = `/v1/admin/organisations/${id}`;
  return client.post(`${path}/approve`, { version: (await client.get(path)).body.version });
};
/** Sends what waits for this address and returns the last email. */
const mailTo = async (recipient: string) => (await sendOutbox(h.services, { recipient }), h.lastEmailTo(recipient));

describe("business approval", () => {
  it("approves, suspends and brings back a business, with history and emails", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    const path = `/v1/admin/organisations/${business.publicId}`;
    expect((await admin.client.post(`${path}/suspend`, { note: "x" })).status).toBe(409);
    expect((await approve(admin.client, business.publicId)).body.status).toBe("APPROVED");
    expect((await mailTo(business.owner.email))?.subject).toMatch(/approved/);
    expect((await admin.client.post(`${path}/suspend`, {})).body.error.fields[0].path).toBe("note");
    expect((await admin.client.post(`${path}/suspend`, { note: "Papers expired" })).body.status).toBe("SUSPENDED");

    // The GSTIN stays taken while the business is suspended.
    const second = await h.createOrganisation();
    expect((await approve(admin.client, second.publicId)).status).toBe(409);
    expect((await mailTo(business.owner.email))?.text).toContain("Papers expired");

    const { body } = await approve(admin.client, business.publicId);
    expect(body.reviews.map(({ status }: { status: string }) => status)).toEqual(["APPROVED", "SUSPENDED", "APPROVED"]);
    expect((await h.audit(business.publicId)).map(({ action }) => action)).toEqual(["organisation.approved", "organisation.suspended", "organisation.approved"]);
  });

  it("never approves two businesses with one GSTIN, even at the same moment", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const gstin = "29AAPFU0939F1ZR";
    const pair = [await h.createOrganisation({ gstin }), await h.createOrganisation({ gstin })];
    const results = await Promise.all(pair.map(({ publicId }) => approve(admin.client, publicId)));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it("needs a GST certificate before approval", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation({ gstin: "07AAPFU0939F1ZX" });
    await h.db.organisationDocument.updateMany({ where: { organisationId: business.id }, data: { kind: "OTHER" } });
    expect((await approve(admin.client, business.publicId)).status).toBe(409);
  });

  it("approves only what the approver has seen", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation({ gstin: "33AAPFU0939F1Z2" });
    const path = `/v1/admin/organisations/${business.publicId}`;
    const { version } = (await admin.client.get(path)).body;
    await h.db.organisationDocument.create({ data: { organisationId: business.id, kind: "GST_CERTIFICATE", fileName: "other.pdf", mimeType: "application/pdf", sizeBytes: 1, sha256: "b".repeat(64), storageKey: randomUUID() } });
    expect((await admin.client.post(`${path}/approve`, { version })).status).toBe(409);
    expect((await approve(admin.client, business.publicId)).status).toBe(200);
  });

  it("keeps a decision when the email cannot be sent, and tries again", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    expect((await admin.client.post(`/v1/admin/organisations/${business.publicId}/request-information`, { note: "Please send a clearer copy" })).status).toBe(200);
    const down = { ...h.services, messenger: { ...h.services.messenger, email: () => Promise.reject(new Error("down")) } };
    expect(await sendOutbox(down, { recipient: business.owner.email })).toEqual({ sent: 0, failed: 1 });
    await h.db.notificationOutbox.updateMany({ where: { recipient: business.owner.email }, data: { nextAttemptAt: new Date() } });
    expect((await mailTo(business.owner.email))?.text).toContain("Please send a clearer copy");
  });

  it("closes a suspended business for good, frees its GSTIN, and lets its owner be deleted with the orders kept", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const gstin = "36AAPFU0939F1ZW";
    const business = await h.createOrganisation({ gstin });
    const path = `/v1/admin/organisations/${business.publicId}`;
    expect((await approve(admin.client, business.publicId)).status).toBe(200);
    expect((await admin.client.post(`${path}/close`, { note: "x" })).status).toBe(409);
    await admin.client.post(`${path}/suspend`, { note: "They asked for it" });
    expect((await admin.client.post(`${path}/close`, { note: "Closed as you asked" })).body.status).toBe("REJECTED");
    expect((await mailTo(business.owner.email))?.subject).toMatch(/closed/);
    expect((await approve(admin.client, (await h.createOrganisation({ gstin })).publicId)).status).toBe(200);

    const order = await h.db.order.create({
      data: { number: randomUUID().slice(0, 16), organisationId: business.id, customerId: business.owner.id, status: "DELIVERED", paymentMethod: "ONLINE", email: business.owner.email, phone: "+919876543210", placeOfSupply: "36", taxIncluded: false, subtotalPaise: 1, taxPaise: 0, totalPaise: 1, reservationRef: randomUUID(), addresses: SHIP_TO },
    });
    const { publicId } = await h.db.dataRequest.create({ data: { customerId: business.owner.id, type: "DELETION", dueAt: new Date() } });
    expect((await admin.client.patch(`/v1/admin/privacy-requests/${publicId}`, { status: "COMPLETED", resolution: "Done" })).status).toBe(200);
    expect(await h.db.organisation.findUniqueOrThrow({ where: { id: business.id }, include: { documents: true } })).toMatchObject({ contactName: "Deleted", contactPhone: "", documents: [] });
    expect((await h.db.order.findUniqueOrThrow({ where: { id: order.id } })).organisationId).toBe(business.id);
  });

  it("opens documents only through a short-lived personal link", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const other = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    const base = `/v1/admin/organisations/${business.publicId}/documents/${business.documents[0]!.publicId}`;
    const { body } = await admin.client.post(`${base}/link`);
    const file = await admin.client.get(body.path);
    expect(file.status).toBe(200);
    expect(file.headers["content-disposition"]).toMatch(/^attachment/);
    expect(file.body.toString()).toContain("%PDF");

    expect((await other.client.get(body.path)).status).toBe(403);
    expect((await h.client("staff").get(body.path)).status).toBe(401);
    expect((await admin.client.get(`${base}/content?expires=${Date.now() + 3_600_000}&signature=${"0".repeat(64)}`)).status).toBe(403);
    const expired = Date.now() - 1;
    const signature = h.keys.sign("document-link", `${admin.publicId}:${business.documents[0]!.publicId}:${expired}`);
    expect((await admin.client.get(`${base}/content?expires=${expired}&signature=${signature}`)).status).toBe(403);
    expect((await h.audit(business.publicId)).map(({ action }) => action)).toContain("organisation.document_opened");
  });
});

describe("customer data requests", () => {
  const request = (customerId: bigint, type: "DELETION" | "ACCESS") =>
    h.db.dataRequest.create({ data: { customerId, type, details: "Please help", dueAt: new Date(Date.now() + 86_400_000) } });

  it("removes personal details when a deletion is completed, once", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const customer = await h.createCustomer({ name: "Private Person" });
    await h.db.customerAddress.create({
      data: { customerId: customer.id, name: "Private Person", phone: "+919876543210", line1: "1 Road", city: "Pune", stateCode: "27", pincode: "411001" },
    });
    const { publicId } = await request(customer.id, "DELETION");
    const path = `/v1/admin/privacy-requests/${publicId}`;
    expect((await admin.client.patch(path, { status: "COMPLETED", resolution: "Your details were removed." })).status).toBe(200);
    expect((await admin.client.patch(path, { status: "REJECTED", resolution: "Again" })).status).toBe(409);

    const saved = await h.db.customer.findUniqueOrThrow({ where: { id: customer.id }, include: { addresses: true, sessions: true, dataRequests: true } });
    expect(saved).toMatchObject({ name: "Deleted customer", passwordHash: null, status: "ANONYMISED", addresses: [], sessions: [] });
    expect(saved.dataRequests[0]?.details).toBeNull();
    expect((await mailTo(customer.email))?.text).toContain("completed");
    await cleanOutbox(h.db);
    expect(await h.db.notificationOutbox.count({ where: { recipient: customer.email } })).toBe(0);
    expect(await h.db.customer.count({ where: { email: customer.email } })).toBe(0);
  });

  it("also removes a rejected business application with its documents", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    expect((await admin.client.post(`/v1/admin/organisations/${business.publicId}/reject`, { note: "Papers do not match" })).status).toBe(200);
    const { publicId } = await request(business.owner.id, "DELETION");
    expect((await admin.client.patch(`/v1/admin/privacy-requests/${publicId}`, { status: "COMPLETED", resolution: "Done" })).status).toBe(200);
    expect(await h.db.organisation.count({ where: { id: business.id } })).toBe(0);
    expect(h.files.has(business.documents[0]!.storageKey)).toBe(false);
  });

  it("never deletes what another account sent with the same email, and first asks to finish an open guest complaint", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const [customer, other] = [await h.createCustomer(), await h.createCustomer()];
    const complaint = (customerId: bigint | null, status: "OPEN" | "RESOLVED") =>
      h.db.grievance.create({
        data: { number: randomUUID().slice(0, 18), customerId, status, category: "OTHER", name: "Somebody", email: customer.email, subject: "Help", acknowledgeBy: new Date(), resolveBy: new Date() },
      });
    const lead = await h.db.lead.create({ data: { source: "CONTACT_FORM", name: "Other", email: customer.email, customerId: other.id } });
    const theirs = await complaint(other.id, "OPEN");
    const guest = await complaint(null, "OPEN");
    const { publicId } = await request(customer.id, "DELETION");
    const complete = () => admin.client.patch(`/v1/admin/privacy-requests/${publicId}`, { status: "COMPLETED", resolution: "Done" });
    expect((await complete()).status).toBe(409);
    await h.db.grievance.update({ where: { id: guest.id }, data: { status: "RESOLVED" } });
    expect((await complete()).status).toBe(200);
    expect(await h.db.grievance.findMany({ where: { id: { in: [theirs.id, guest.id] } }, select: { id: true } })).toEqual([{ id: theirs.id }]);
    expect(await h.db.lead.count({ where: { id: lead.id } })).toBe(1);
  });

  it("does not delete the owner of a live business", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    const { publicId } = await request(business.owner.id, "DELETION");
    expect((await admin.client.patch(`/v1/admin/privacy-requests/${publicId}`, { status: "COMPLETED", resolution: "Done" })).status).toBe(409);
    expect((await h.db.dataRequest.findUniqueOrThrow({ where: { publicId } })).status).toBe("OPEN");
  });

  it("is closed to Managers and Staff", async () => {
    const manager = await h.createStaff({ role: "manager", modules: ["customers"] });
    expect((await manager.client.get("/v1/admin/privacy-requests")).status).toBe(403);
  });
});

it("asks for a new two-factor code before the bank account for transfers changes", async () => {
  const admin = await h.createStaff({ role: "admin" });
  const { business } = (await admin.client.get("/v1/admin/settings")).body;
  await h.db.staffSession.updateMany({ where: { ownerId: admin.id }, data: { twoFactorAt: new Date(Date.now() - 11 * 60_000) } });
  const answer = await admin.client.patch("/v1/admin/settings", { business: { ...business, bankAccountNumber: "999888777666" } });
  expect(answer.body.error.code).toBe("REAUTHENTICATION_REQUIRED");
  expect((await admin.client.get("/v1/admin/settings")).body.business.bankAccountNumber).not.toBe("999888777666");
});

it("forgets logins and codes a month after they ended", async () => {
  const customer = await h.createCustomer();
  const [longAgo, lastWeek] = [40, 7].map((days) => new Date(Date.now() - days * 86_400_000));
  const session = (tokenHash: string, dates: object) => h.db.customerSession.create({ data: { ownerId: customer.id, tokenHash: tokenHash.padEnd(64, randomUUID()), expiresAt: new Date(Date.now() + 86_400_000), ...dates } });
  await session("a", { expiresAt: longAgo });
  await session("b", { revokedAt: longAgo });
  const kept = await session("c", { expiresAt: lastWeek });
  await h.db.verificationToken.create({ data: { ownerId: customer.id, purpose: "x", tokenHash: "d".repeat(64), expiresAt: longAgo! } });
  await cleanLogins(h.db);
  const left = await h.db.customerSession.findMany({ where: { ownerId: customer.id }, orderBy: { id: "asc" }, select: { id: true } });
  // The one that is open now, and the one that ended last week.
  expect(left).toHaveLength(2);
  expect(left[1]).toEqual({ id: kept.id });
  expect(await h.db.verificationToken.count({ where: { ownerId: customer.id } })).toBe(0);
});
