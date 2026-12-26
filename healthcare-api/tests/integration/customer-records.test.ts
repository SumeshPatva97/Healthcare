import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { issueEmailChange } from "../../src/modules/customers/helpers.js";
import { issueLink } from "../../src/modules/identity/tokens.js";
import { createHarness, linkToken, PASSWORD } from "./support/harness.js";
import { SHIP_TO } from "./support/orders.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;

type Client = ReturnType<typeof h.client>;
type Person = Awaited<ReturnType<typeof h.createCustomer>>;
const pathOf = ({ publicId }: { publicId: string }) => `/v1/admin/customers/${publicId}`;
const ALL = ["customers", "orders", "leads", "complaints", "organisations"] as const;

function createOrder(customer: Person, { assignedStaffId = null, paid, refunded = 0 }: { assignedStaffId?: bigint | null; paid?: number; refunded?: number } = {}) {
  const mark = randomUUID();
  return db.order.create({
    data: {
      addresses: SHIP_TO,
      number: `HE-${mark.slice(0, 13).toUpperCase()}`, reservationRef: mark, customerId: customer.id, assignedStaffId, paymentMethod: "ONLINE", email: customer.email, phone: "+919876543210",
      placeOfSupply: "27", taxIncluded: true, subtotalPaise: paid ?? 500, taxPaise: 0, totalPaise: paid ?? 500,
      payment: { create: { method: "ONLINE", amountPaise: paid ?? 500, refundedPaise: refunded, ...(paid && { status: "PAID", paidAt: new Date() }) } },
    },
  });
}
const createLead = (customer: Person, assignedStaffId: bigint | null = null) =>
  db.lead.create({ data: { source: "PHONE", name: customer.name, email: customer.email, customerId: customer.id, assignedStaffId } });
const createComplaint = (customer: Person, assignedStaffId: bigint | null = null) =>
  db.grievance.create({
    data: { number: `HC-${randomUUID().slice(0, 13)}`, customerId: customer.id, assignedStaffId, category: "OTHER", name: customer.name, email: customer.email, subject: "Late parcel", acknowledgeBy: new Date(), resolveBy: new Date() },
  });
const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);

/** The customers this employee finds, out of the ones a test made. */
async function visible({ client }: { client: Client }, name: string, query = "") {
  const { status, body } = await client.get(`/v1/admin/customers?q=${encodeURIComponent(name)}${query}`);
  expect(status).toBe(200);
  expect(body.meta.total).toBe(body.data.length);
  return ids(body.data);
}

describe("scope", () => {
  it("shows staff and managers a customer only through an order, lead or complaint of theirs, and only those records", async () => {
    const name = `Scope ${randomUUID()}`;
    const [manager, otherManager] = [await h.createStaff({ role: "manager", modules: [...ALL] }), await h.createStaff({ role: "manager", modules: [...ALL] })];
    const member = await h.createStaff({ role: "staff", modules: [...ALL], managerId: manager.id });
    const colleague = await h.createStaff({ role: "staff", modules: [...ALL], managerId: manager.id });
    const admin = await h.createStaff({ role: "admin" });
    const people = await Promise.all(Array.from({ length: 5 }, () => h.createCustomer({ name })));
    const [byOrder, byLead, byComplaint, unassigned, without] = people as [Person, Person, Person, Person, Person];

    const own = await createOrder(byOrder, { assignedStaffId: member.id, paid: 900, refunded: 200 });
    const other = await createOrder(byOrder, { assignedStaffId: colleague.id, paid: 5000 });
    const hidden = [await createLead(byOrder, otherManager.id), await createComplaint(byOrder, colleague.id)] as const;
    const lead = await createLead(byLead, member.id);
    const complaint = await createComplaint(byComplaint, member.id);
    await createOrder(unassigned);

    const newestFirst = (...rows: Person[]) => rows.toSorted((a, b) => Number(b.id - a.id)).map(({ publicId }) => publicId);
    expect(await visible(member, name)).toEqual(newestFirst(byOrder, byLead, byComplaint));
    expect(await visible(colleague, name)).toEqual([byOrder.publicId]);
    expect(await visible(manager, name)).toEqual(newestFirst(byOrder, byLead, byComplaint, unassigned));
    expect(await visible(otherManager, name)).toEqual(newestFirst(byOrder, unassigned));
    expect(await visible(admin, name)).toEqual(newestFirst(...people));
    for (const person of [unassigned, without]) expect((await member.client.get(pathOf(person))).status).toBe(404);
    expect((await manager.client.get(pathOf(without))).status).toBe(404);

    const seen = (await member.client.get(pathOf(byOrder))).body;
    expect(seen).toMatchObject({ orderCount: 1, spentPaise: 700, orders: [{ id: own.publicId, number: own.number, status: "PENDING", totalPaise: 900 }], leads: [], complaints: [] });
    expect((await member.client.get(`/v1/admin/customers?q=${byOrder.email}`)).body.data[0].orderCount).toBe(1);
    expect(await member.client.get(pathOf(byLead))).toMatchObject({ body: { leads: [{ id: lead.publicId, source: "PHONE", status: "NEW" }], orders: [], orderCount: 0, spentPaise: 0 } });
    expect(await member.client.get(pathOf(byComplaint))).toMatchObject({ body: { complaints: [{ id: complaint.publicId, subject: "Late parcel", status: "OPEN" }] } });

    const team = (await manager.client.get(pathOf(byOrder))).body;
    expect(ids(team.orders)).toEqual([other.publicId, own.publicId]);
    expect(team).toMatchObject({ orderCount: 2, spentPaise: 5700, leads: [], complaints: [{ id: hidden[1].publicId }] });
    const all = (await admin.client.get(pathOf(byOrder))).body;
    expect([ids(all.leads), ids(all.complaints)]).toEqual([[hidden[0].publicId], [hidden[1].publicId]]);
  });

  it("does not open a customer through a module the employee does not have", async () => {
    const customer = await h.createCustomer();
    const [supporter, seller] = [await h.createStaff({ role: "staff", modules: ["customers", "complaints"] }), await h.createStaff({ role: "manager", modules: ["customers", "orders"] })];
    await createOrder(customer, { assignedStaffId: supporter.id });
    expect((await supporter.client.get(pathOf(customer))).status).toBe(404);
    await createComplaint(customer, supporter.id);
    expect((await supporter.client.get(pathOf(customer))).body).toMatchObject({ orders: null, orderCount: null, spentPaise: null, leads: null, businesses: null, complaints: [{}] });
    expect((await supporter.client.get(`/v1/admin/customers?q=${customer.email}`)).body.data[0].orderCount).toBeNull();
    expect((await seller.client.get(pathOf(customer))).status).toBe(404);
  });

  it("needs the customers module, and more than reading to block", async () => {
    const customer = await h.createCustomer();
    const [outsider, member] = [await h.createStaff({ role: "manager", modules: ["orders"] }), await h.createStaff({ role: "staff", modules: ["customers", "orders"] })];
    await createOrder(customer, { assignedStaffId: member.id });
    expect((await outsider.client.get("/v1/admin/customers")).status).toBe(403);
    expect((await outsider.client.get(pathOf(customer))).status).toBe(403);
    expect((await customer.client.get("/v1/admin/customers")).status).toBe(401);
    expect((await member.client.get(pathOf(customer))).status).toBe(200);
    for (const action of ["block", "unblock"]) expect((await member.client.post(`${pathOf(customer)}/${action}`, { reason: "Fraud" })).status).toBe(403);
    // A manager may block, but only people in their scope.
    const manager = await h.createStaff({ role: "manager", modules: ["customers", "orders"] });
    expect((await manager.client.post(`${pathOf(customer)}/block`, { reason: "Fraud" })).status).toBe(404);
    expect((await db.customer.findUniqueOrThrow({ where: { id: customer.id } })).status).toBe("ACTIVE");
  });
});

describe("finding customers", () => {
  it("searches by name, email and phone, filters, and leaves deleted people out", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const name = `Search ${randomUUID()}`;
    const phone = `+919${String(Date.now()).slice(-9)}`;
    const [plain, blocked, deleted] = [await h.createCustomer({ name }), await h.createCustomer({ name }), await h.createCustomer({ name })];
    await db.customer.update({ where: { id: plain.id }, data: { phone } });
    await db.customer.update({ where: { id: blocked.id }, data: { status: "DISABLED" } });
    await db.customer.update({ where: { id: deleted.id }, data: { status: "ANONYMISED" } });
    const [{ owner }, applicant] = [await h.createOrganisation({ status: "APPROVED" }), (await h.createOrganisation()).owner];
    await db.customer.updateMany({ where: { id: { in: [owner.id, applicant.id] } }, data: { name } });

    expect(await visible(admin, name)).toEqual([applicant, owner, blocked, plain].map(({ publicId }) => publicId));
    expect(await visible(admin, blocked.email.toUpperCase())).toEqual([blocked.publicId]);
    expect(await visible(admin, `${phone.slice(3, 8)} ${phone.slice(8)}`)).toEqual([plain.publicId]);
    expect(await visible(admin, name, "&status=DISABLED")).toEqual([blocked.publicId]);
    // Someone whose application is not approved still buys at retail prices.
    expect(await visible(admin, name, "&kind=business")).toEqual([owner.publicId]);
    expect(await visible(admin, name, "&kind=retail&status=ACTIVE")).toEqual([applicant.publicId, plain.publicId]);
    expect((await admin.client.get("/v1/admin/customers?status=ANONYMISED")).status).toBe(400);
    const second = (await admin.client.get(`/v1/admin/customers?q=${encodeURIComponent(name)}&pageSize=1&page=2`)).body;
    expect([ids(second.data), second.meta.total]).toEqual([[owner.publicId], 4]);
    for (const response of [await admin.client.get(pathOf(deleted)), await admin.client.post(`${pathOf(deleted)}/unblock`)]) expect(response.status).toBe(404);
  });

  it("shows the person and their businesses without secrets or addresses", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const { owner, ...organisation } = await h.createOrganisation({ status: "APPROVED" });
    await db.customer.update({ where: { id: owner.id }, data: { phone: "+919812345678" } });
    await db.customerAddress.create({ data: { customerId: owner.id, name: "Home", phone: "+919812345678", line1: "7 Secret Lane", city: "Pune", stateCode: "27", pincode: "411001" } });
    const { body } = await admin.client.get(pathOf(owner));
    expect(body).toEqual({
      id: owner.publicId, name: "Business Owner", email: owner.email, phone: "+919812345678", status: "ACTIVE", business: organisation.legalName, orderCount: 0, createdAt: owner.createdAt.toISOString(),
      emailVerified: true, phoneVerified: false, lastLoginAt: null, spentPaise: 0, orders: [], leads: [], complaints: [],
      businesses: [{ id: organisation.publicId, name: organisation.legalName, role: "OWNER", status: "APPROVED" }],
    });
    const manager = await h.createStaff({ role: "manager", modules: [...ALL] });
    await createOrder(owner);
    await db.organisation.update({ where: { id: organisation.id }, data: { assignedStaffId: admin.id } });
    expect((await manager.client.get(pathOf(owner))).body).toMatchObject({ business: organisation.legalName, businesses: [] });
  });
});

describe("blocking", () => {
  const store = (path: string, body: object) => h.client("customer").post(`/v1/store/${path}`, body);
  const login = (email: string) => store("auth/login", { email, password: PASSWORD });

  it("closes every way in, and opens only the login again", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const customer = await h.createCustomer();
    const newEmail = `new-${randomUUID()}@shop.test`;
    await customer.client.post("/v1/store/account/email", { newEmail, currentPassword: PASSWORD });
    const changeLink = linkToken(h.lastEmailTo(newEmail));
    await store("auth/forgot-password", { email: customer.email });
    const resetLink = linkToken(h.lastEmailTo(customer.email));
    const verifyLink = await db.$transaction((tx) => issueLink(tx, "customer", customer.id, "verify-email"));
    expect((await customer.client.get("/v1/store/account")).status).toBe(200);
    expect([changeLink, resetLink]).not.toContain("");

    expect((await admin.client.post(`${pathOf(customer)}/block`, { reason: " " })).status).toBe(400);
    const blocked = await admin.client.post(`${pathOf(customer)}/block`, { reason: "Orders placed with stolen cards" });
    expect(blocked).toMatchObject({ status: 200, body: { id: customer.publicId, status: "DISABLED" } });
    expect((await admin.client.post(`${pathOf(customer)}/block`, { reason: "Again" })).status).toBe(409);

    const useLinks = async (links: { reset: string; verify: string; change: string }) => [
      (await store("auth/reset-password", { token: links.reset, password: "another long password" })).status,
      (await store("auth/verify", { token: links.verify, password: PASSWORD })).status,
      (await store("account/email/confirm", { token: links.change, password: PASSWORD })).status,
    ];
    const old = { reset: resetLink, verify: verifyLink, change: changeLink };
    expect((await customer.client.get("/v1/store/account")).status).toBe(401);
    // The same answer as for a wrong password.
    expect((await login(customer.email)).body.error).toMatchObject({ code: "UNAUTHENTICATED", message: "The email or password is not correct." });
    expect(await useLinks(old)).toEqual([400, 400, 400]);
    const sent = h.emails.length;
    await store("auth/forgot-password", { email: customer.email });
    await store("auth/register", { name: "Asha", email: customer.email, password: "another long password", acceptTerms: true });
    expect(h.emails.length).toBe(sent);

    // Links and a session that were being made at the moment of blocking.
    const late = await db.$transaction(async (tx) => ({
      reset: await issueLink(tx, "customer", customer.id, "password-reset"),
      verify: await issueLink(tx, "customer", customer.id, "verify-email"),
      change: await issueEmailChange(tx, customer.id, newEmail),
    }));
    await db.customerSession.updateMany({ where: { ownerId: customer.id }, data: { revokedAt: null } });
    expect(await useLinks(late)).toEqual([403, 400, 400]);
    expect((await customer.client.get("/v1/store/account")).status).toBe(401);

    expect((await admin.client.post(`${pathOf(customer)}/unblock`)).body.status).toBe("ACTIVE");
    expect((await admin.client.post(`${pathOf(customer)}/unblock`)).status).toBe(409);
    expect((await customer.client.get("/v1/store/account")).status).toBe(401);
    expect(await useLinks(late)).toEqual([400, 400, 400]);
    expect((await login(customer.email)).status).toBe(200);

    const log = (await h.audit(customer.publicId)).filter(({ actorType }) => actorType === "STAFF");
    expect(log.map(({ action, actorId, changes }) => [action, actorId, changes])).toEqual([
      ["customer.blocked", admin.publicId, { reason: "Orders placed with stolen cards" }],
      ["customer.unblocked", admin.publicId, null],
    ]);
  });
});
