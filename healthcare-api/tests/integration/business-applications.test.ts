import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const harness = createHarness();
const { db } = harness;
afterAll(harness.close);

const APPLICATIONS = "/v1/store/business-applications";
const application = { legalName: "Rao Wellness LLP", gstin: "27aapfu0939f1zv", businessType: "RETAILER", contactName: "Asha Rao", contactPhone: "9876543210" };
const PDF = Buffer.from("%PDF-1.7\ntest");

type Customer = Awaited<ReturnType<typeof harness.createCustomer>>;

async function apply(customer: Customer): Promise<string> {
  const response = await customer.client.post(APPLICATIONS, application);
  expect(response.status).toBe(201);
  return response.body.id as string;
}

const upload = (customer: Customer, id: string, data: Buffer, fileName = "gst.pdf") =>
  customer.client.send("post", `${APPLICATIONS}/${id}/documents?${new URLSearchParams({ kind: "GST_CERTIFICATE", fileName })}`, data, {
    "Content-Type": "application/octet-stream",
  });

describe("business application", () => {
  it("is saved once, with the GSTIN checked and the owner recorded", async () => {
    const customer = await harness.createCustomer();
    const wrong = await customer.client.post(APPLICATIONS, { ...application, gstin: "27AAPFU0938F1ZV" });
    expect(wrong.body.error.fields[0].path).toBe("gstin");

    const results = await Promise.all([1, 2].map(() => customer.client.post(APPLICATIONS, application)));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { data } = (await customer.client.get(APPLICATIONS)).body;
    expect(data).toMatchObject([{ status: "SUBMITTED", role: "OWNER", gstin: "27AAPFU0939F1ZV", contactPhone: "+919876543210", documents: [] }]);
    expect((await customer.client.get("/v1/store/account")).body.business).toBeNull();
    expect((await harness.audit(data[0].id)).map(({ action }) => action)).toEqual(["organisation.applied"]);
  });

  it("can be corrected only when staff ask, and only by its owner", async () => {
    const customer = await harness.createCustomer();
    const stranger = await harness.createCustomer();
    const id = await apply(customer);
    const corrected = { ...application, legalName: "Rao Wellness Private Limited" };
    expect((await customer.client.post(`${APPLICATIONS}/${id}/resubmit`, corrected)).status).toBe(409);
    await db.organisation.update({ where: { publicId: id }, data: { status: "INFO_REQUESTED" } });
    expect((await stranger.client.post(`${APPLICATIONS}/${id}/resubmit`, corrected)).status).toBe(404);
    const sent = await customer.client.post(`${APPLICATIONS}/${id}/resubmit`, corrected);
    expect(sent.body).toMatchObject({ status: "SUBMITTED", legalName: corrected.legalName });
  });
});

describe("documents", () => {
  it("trusts the content, not the name", async () => {
    const customer = await harness.createCustomer();
    const id = await apply(customer);
    const saved = await upload(customer, id, PDF, "../../etc/passwd\r\n.pdf");
    expect(saved.status).toBe(201);
    expect(saved.body.fileName).not.toMatch(/[/\r\n]/);
    const row = await db.organisationDocument.findUniqueOrThrow({ where: { publicId: saved.body.id } });
    expect(row.mimeType).toBe("application/pdf");
    expect(harness.files.get(row.storageKey)).toEqual(PDF);

    expect((await upload(customer, id, Buffer.from("<script>alert(1)</script>"))).status).toBe(400);
    expect((await upload(customer, id, Buffer.alloc(0))).status).toBe(400);
    expect((await upload(customer, id, Buffer.concat([PDF, Buffer.alloc(6 * 1024 * 1024)]))).status).toBe(413);
  });

  it("refuses strangers, too many files and closed applications", async () => {
    const customer = await harness.createCustomer();
    const stranger = await harness.createCustomer();
    const id = await apply(customer);
    expect((await upload(stranger, id, PDF)).status).toBe(404);
    const { id: organisationId } = await db.organisation.findUniqueOrThrow({ where: { publicId: id } });
    await db.organisationDocument.createMany({
      data: Array.from({ length: 9 }, () => ({ organisationId, kind: "OTHER" as const, fileName: "x.pdf", mimeType: "application/pdf", sizeBytes: 1, sha256: "0".repeat(64), storageKey: randomUUID() })),
    });
    const results = await Promise.all([1, 2, 3].map(() => upload(customer, id, PDF)));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    await db.organisationDocument.deleteMany({ where: { organisationId } });
    await db.organisation.update({ where: { id: organisationId }, data: { status: "APPROVED" } });
    expect((await upload(customer, id, PDF)).status).toBe(409);
  });
});

describe("deleting a document", () => {
  it("is possible only for the owner, and only until approval", async () => {
    const [organisation, other] = [await harness.createOrganisation(), await harness.createOrganisation()];
    const { client } = organisation.owner;
    const [document] = organisation.documents;
    const path = `${APPLICATIONS}/${organisation.publicId}/documents/${document!.publicId}`;
    expect((await other.owner.client.delete(path)).status).toBe(404);
    // Another business's document cannot be reached through one's own.
    expect((await other.owner.client.delete(`${APPLICATIONS}/${other.publicId}/documents/${document!.publicId}`)).status).toBe(404);
    const buyer = await harness.createCustomer();
    await db.organisationMember.create({ data: { organisationId: organisation.id, customerId: buyer.id, role: "BUYER", status: "ACTIVE" } });
    expect((await buyer.client.delete(path)).status).toBe(404);
    for (const status of ["APPROVED", "SUSPENDED"] as const) {
      await db.organisation.update({ where: { id: organisation.id }, data: { status } });
      expect((await client.delete(path)).status).toBe(409);
    }
    expect(await db.organisationDocument.count({ where: { id: document!.id } })).toBe(1);

    await db.organisation.update({ where: { id: organisation.id }, data: { status: "SUBMITTED" } });
    const staff = await harness.createStaff({ role: "admin" });
    const file = `/v1/admin/organisations/${organisation.publicId}/documents/${document!.publicId}`;
    const link = (await staff.client.post(`${file}/link`)).body.path as string;
    expect((await staff.client.get(link)).status).toBe(200);
    expect((await client.delete(path)).status).toBe(204);
    expect((await client.delete(path)).status).toBe(404);
    await harness.settle();
    expect(harness.files.has(document!.storageKey)).toBe(false);
    // A link made just before stops working too.
    expect((await staff.client.get(link)).status).toBe(404);
    expect((await staff.client.post(`${file}/link`)).status).toBe(404);
    expect((await harness.audit(organisation.publicId)).map(({ action }) => action)).toContain("organisation.document_deleted");
  });

  it("cannot leave an approved business without its GST certificate", async () => {
    const staff = await harness.createStaff({ role: "admin" });
    for (let round = 0; round < 8; round++) {
      const organisation = await harness.createOrganisation();
      const { version } = (await staff.client.get(`/v1/admin/organisations/${organisation.publicId}`)).body;
      const answers = await Promise.all([
        staff.client.post(`/v1/admin/organisations/${organisation.publicId}/approve`, { version }),
        organisation.owner.client.delete(`${APPLICATIONS}/${organisation.publicId}/documents/${organisation.documents[0]!.publicId}`),
      ]);
      expect([[200, 409], [409, 204]]).toContainEqual(answers.map(({ status }) => status));
      const { status, documents } = await db.organisation.findUniqueOrThrow({ where: { id: organisation.id }, include: { documents: true } });
      expect(documents.length).toBe(status === "APPROVED" ? 1 : 0);
      // Frees the GSTIN, so the next round can be approved too.
      await db.organisation.update({ where: { id: organisation.id }, data: { status: "REJECTED", approvedGstin: null } });
    }
  });
});

describe("invitations sent by the owner", () => {
  type Sent = { id: string; email: string };
  const setUp = async () => {
    const organisation = await harness.createOrganisation({ status: "APPROVED" });
    const base = `${APPLICATIONS}/${organisation.publicId}`;
    const { client } = organisation.owner;
    return {
      organisation, base, client,
      invite: (address: string) => client.post(`${base}/members`, { email: address }),
      sent: async () => (await client.get(`${base}/invitations`)).body.data as Sent[],
    };
  };
  const received = async (customer: Customer) => (await customer.client.get("/v1/store/account/business-invitations")).body.data as { id: string }[];

  it("look the same with and without an account, whatever the invited person does", async () => {
    const { base, client, invite, sent } = await setUp();
    const buyer = await harness.createCustomer({ name: "Secret Name" });
    const stranger = `nobody-${randomUUID()}@shop.test`;
    for (const address of [buyer.email, stranger, buyer.email, stranger]) expect((await invite(address)).status).toBe(202);
    const before = await sent();
    expect(before.map(({ email }) => email)).toEqual([stranger, buyer.email]);
    expect(Object.keys(before[0]!)).toEqual(Object.keys(before[1]!));
    expect(JSON.stringify(before)).not.toContain("Secret Name");

    // A refusal would also reveal that the account exists.
    const [invitation] = await received(buyer);
    await buyer.client.delete(`/v1/store/account/business-invitations/${invitation!.id}`);
    expect(await sent()).toEqual(before);
    // They can be invited again.
    await invite(buyer.email);
    expect(await received(buyer)).toHaveLength(1);
    expect(await sent()).toEqual(before);

    const cancelled = [];
    for (const { id } of before) cancelled.push(await client.delete(`${base}/invitations/${id}`), await client.delete(`${base}/invitations/${id}`));
    expect(cancelled.map(({ status }) => status)).toEqual([204, 404, 204, 404]);
    expect(await sent()).toEqual([]);
    expect(await received(buyer)).toEqual([]);
  });

  it("cannot be seen or cancelled by anyone else", async () => {
    const { organisation, base, invite, sent } = await setUp();
    const other = await setUp();
    const buyer = await harness.createCustomer();
    await invite(buyer.email);
    const [{ id }] = (await sent()) as [Sent];
    for (const { client } of [other, buyer]) {
      expect((await client.get(`${base}/invitations`)).status).toBe(404);
      expect((await client.delete(`${base}/invitations/${id}`)).status).toBe(404);
    }
    expect((await other.client.delete(`${other.base}/invitations/${id}`)).status).toBe(404);
    expect(await other.sent()).toEqual([]);
    expect(await received(buyer)).toHaveLength(1);

    await buyer.client.post(`/v1/store/account/business-invitations/${id}/accept`);
    expect((await buyer.client.get(`${base}/invitations`)).status).toBe(404);
    // Once accepted, the person is a buyer and is removed as one.
    expect(await sent()).toEqual([]);
    expect((await organisation.owner.client.delete(`${base}/invitations/${id}`)).status).toBe(404);
    expect((await buyer.client.get("/v1/store/account")).body.business).not.toBeNull();
  });

  it("follow the person when their email changes", async () => {
    const { base, client, invite, sent } = await setUp();
    const buyer = await harness.createCustomer();
    await invite(buyer.email);
    await db.customer.update({ where: { id: buyer.id }, data: { email: `moved-${randomUUID()}@shop.test` } });
    const [{ id }] = (await sent()) as [Sent];
    expect((await client.delete(`${base}/invitations/${id}`)).status).toBe(204);
    expect(await received(buyer)).toEqual([]);
  });

  it("end after thirty days and can then be sent again", async () => {
    const { organisation, invite, sent } = await setUp();
    const buyer = await harness.createCustomer();
    await invite(buyer.email);
    const [{ id }] = (await sent()) as [Sent];
    const past = new Date(Date.now() - 31 * 86_400_000);
    await db.verificationToken.updateMany({ where: { ownerId: organisation.owner.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await db.organisationMember.update({ where: { publicId: id }, data: { createdAt: past } });
    expect(await sent()).toEqual([]);
    expect(await received(buyer)).toEqual([]);
    expect((await buyer.client.post(`/v1/store/account/business-invitations/${id}/accept`)).status).toBe(404);
    await invite(buyer.email);
    expect(await sent()).toHaveLength(1);
    expect(await received(buyer)).toHaveLength(1);
  });

  it("are either accepted or cancelled when both happen at once", async () => {
    const { base, client, invite, sent } = await setUp();
    for (let round = 0; round < 4; round += 1) {
      const buyer = await harness.createCustomer();
      await invite(buyer.email);
      const [{ id }] = (await sent()) as [Sent];
      const [accepted, cancelled] = await Promise.all([
        buyer.client.post(`/v1/store/account/business-invitations/${id}/accept`),
        client.delete(`${base}/invitations/${id}`),
      ]);
      expect([accepted.status, cancelled.status].sort()).toEqual([204, 404]);
      const { business } = (await buyer.client.get("/v1/store/account")).body;
      expect(business === null).toBe(accepted.status === 404);
      expect(await sent()).toEqual([]);
    }
  });
});

describe("buyers", () => {
  it("join only when they accept, and lose access when removed or when the business is suspended", async () => {
    const organisation = await harness.createOrganisation({ status: "APPROVED" });
    const { owner } = organisation;
    const buyer = await harness.createCustomer({ name: "Second Buyer" });
    const members = `${APPLICATIONS}/${organisation.publicId}/members`;

    const known = await owner.client.post(members, { email: buyer.email });
    const unknown = await owner.client.post(members, { email: `nobody-${randomUUID()}@shop.test` });
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text]);
    expect(known.status).toBe(202);
    // The owner cannot use the list to find out which emails have an account.
    expect((await owner.client.get(members)).body.data).toHaveLength(1);
    expect(harness.lastEmailTo(buyer.email)?.subject).toContain(organisation.legalName);

    expect((await buyer.client.get("/v1/store/account")).body.business).toBeNull();
    const [invitation] = (await buyer.client.get("/v1/store/account/business-invitations")).body.data;
    expect((await owner.client.post(`/v1/store/account/business-invitations/${invitation.id}/accept`)).status).toBe(404);
    expect((await buyer.client.post(`/v1/store/account/business-invitations/${invitation.id}/accept`)).status).toBe(204);
    expect((await buyer.client.get("/v1/store/account")).body.business).toEqual({ id: organisation.publicId, legalName: organisation.legalName });

    expect((await buyer.client.get(members)).status).toBe(404);
    expect((await buyer.client.get(APPLICATIONS)).body.data[0]).toMatchObject({ role: "BUYER", documents: [] });

    await db.organisation.update({ where: { id: organisation.id }, data: { status: "SUSPENDED" } });
    expect((await buyer.client.get("/v1/store/account")).body.business).toBeNull();
    await db.organisation.update({ where: { id: organisation.id }, data: { status: "APPROVED" } });

    const list = (await owner.client.get(members)).body.data as { id: string; role: string }[];
    const ownerRow = list.find(({ role }) => role === "OWNER")!;
    expect((await buyer.client.delete(`${members}/${ownerRow.id}`)).status).toBe(404);
    expect((await owner.client.delete(`${members}/${ownerRow.id}`)).status).toBe(409);
    expect((await owner.client.delete(`${members}/${list.find(({ role }) => role === "BUYER")!.id}`)).status).toBe(204);
    expect((await buyer.client.get("/v1/store/account")).body.business).toBeNull();
  });

  it("belong to one business at a time and can decline", async () => {
    const first = await harness.createOrganisation({ status: "APPROVED" });
    const second = await harness.createOrganisation({ status: "APPROVED" });
    await first.owner.client.post(`${APPLICATIONS}/${first.publicId}/members`, { email: second.owner.email });
    const [invitation] = (await second.owner.client.get("/v1/store/account/business-invitations")).body.data;
    expect((await second.owner.client.post(`/v1/store/account/business-invitations/${invitation.id}/accept`)).status).toBe(409);
    expect((await second.owner.client.delete(`/v1/store/account/business-invitations/${invitation.id}`)).status).toBe(204);
    expect((await second.owner.client.get("/v1/store/account/business-invitations")).body.data).toEqual([]);
  });

  it("cannot be invited before approval", async () => {
    const organisation = await harness.createOrganisation();
    expect((await organisation.owner.client.post(`${APPLICATIONS}/${organisation.publicId}/members`, { email: "a@shop.test" })).status).toBe(409);
  });
});
