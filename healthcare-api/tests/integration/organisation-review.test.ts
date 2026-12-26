import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);

describe("business approval", () => {
  it("approves, suspends and brings back a business, with history and emails", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation();
    const path = `/v1/admin/organisations/${business.publicId}`;
    expect((await admin.client.post(`${path}/suspend`, { note: "x" })).status).toBe(409);
    expect((await admin.client.post(`${path}/approve`, {})).body.status).toBe("APPROVED");
    expect(h.lastEmailTo(business.owner.email)?.subject).toMatch(/approved/);
    expect((await admin.client.post(`${path}/suspend`, {})).body.error.fields[0].path).toBe("note");
    expect((await admin.client.post(`${path}/suspend`, { note: "Papers expired" })).body.status).toBe("SUSPENDED");

    // The GSTIN stays taken while the business is suspended.
    const second = await h.createOrganisation();
    expect((await admin.client.post(`/v1/admin/organisations/${second.publicId}/approve`, {})).status).toBe(409);

    const { body } = await admin.client.post(`${path}/approve`, {});
    expect(body.reviews.map(({ status }: { status: string }) => status)).toEqual(["APPROVED", "SUSPENDED", "APPROVED"]);
    expect((await h.audit(business.publicId)).map(({ action }) => action)).toEqual(["organisation.approved", "organisation.suspended", "organisation.approved"]);
  });

  it("never approves two businesses with one GSTIN, even at the same moment", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const gstin = "29AAPFU0939F1ZR";
    const pair = [await h.createOrganisation({ gstin }), await h.createOrganisation({ gstin })];
    const results = await Promise.all(pair.map(({ publicId }) => admin.client.post(`/v1/admin/organisations/${publicId}/approve`, {})));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it("needs a GST certificate before approval", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const business = await h.createOrganisation({ gstin: "07AAPFU0939F1ZX" });
    await h.db.organisationDocument.updateMany({ where: { organisationId: business.id }, data: { kind: "OTHER" } });
    expect((await admin.client.post(`/v1/admin/organisations/${business.publicId}/approve`, {})).status).toBe(409);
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
    expect(h.lastEmailTo(customer.email)?.text).toContain("completed");
    expect(await h.db.customer.count({ where: { email: customer.email } })).toBe(0);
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
