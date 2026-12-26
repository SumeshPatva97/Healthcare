import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
const HOUR = 3_600_000;
const LEADS = "/v1/admin/leads";

type Staff = Awaited<ReturnType<typeof h.createStaff>>;
const newEmail = () => `lead-${randomUUID()}@shop.test`;
const newPhone = () => `+919${randomInt(100_000_000, 999_999_999)}`;
const details = (extra: object = {}) => ({ source: "PHONE", name: "Asha Rao", email: newEmail() as string | null, phone: null as string | null, company: null, productId: null, note: null, anyway: false, ...extra });
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const actions = async (id: string) => (await h.audit(id)).map(({ action }) => action);
const types = (lead: { activities: { type: string }[] }) => lead.activities.map(({ type }) => type);

async function add(staff: Staff, extra: object = {}) {
  const body = details(extra);
  const response = await staff.client.post(LEADS, body);
  expect(response.status).toBe(201);
  const lead = response.body;
  return { lead, id: lead.id as string, path: `${LEADS}/${lead.id}`, email: body.email, phone: body.phone };
}
const edit = ({ name, email, phone, company, product, updatedAt }: { name: string; email: string; phone: string; company: string; product: { id: string } | null; updatedAt: string }, extra: object = {}) =>
  ({ name, email, phone, company, productId: product?.id ?? null, updatedAt, ...extra });
const admin = () => h.createStaff({ role: "admin" });
const wait = (id: string) => db.lead.update({ where: { publicId: id }, data: { waitingSince: new Date() } });

/** A manager with one employee, and another manager with another employee. */
async function teams() {
  const [manager, otherManager] = [await h.createStaff({ role: "manager", modules: ["leads"] }), await h.createStaff({ role: "manager", modules: ["leads"] })];
  const member = await h.createStaff({ role: "staff", modules: ["leads"], managerId: manager.id });
  const stranger = await h.createStaff({ role: "staff", modules: ["leads"], managerId: otherManager.id });
  return { manager, otherManager, member, stranger };
}

describe("who sees a lead", () => {
  it("keeps a colleague's lead out of reach for every route, also with its address", async () => {
    const { manager, otherManager, member, stranger } = await teams();
    const { lead, id, path, email } = await add(member, { company: "Rao Traders", note: "Private remark" });
    expect(lead.assignee.id).toBe(member.publicId);
    const count = async ({ client }: Staff, q = email) => (await client.get(`${LEADS}?q=${q}`)).body.meta.total;
    expect([await count(member), await count(manager), await count(stranger), await count(otherManager)]).toEqual([1, 1, 0, 0]);

    for (const { client } of [stranger, otherManager]) {
      const responses = [
        await client.get(path),
        await client.patch(path, edit(lead)),
        await client.post(`${path}/notes`, { body: "Hi" }),
        await client.post(`${path}/status`, { status: "CONTACTED", reason: null }),
        await client.put(`${path}/follow-up`, { at: inHours(1), note: null }),
        await client.post(`${path}/follow-up/done`, { note: null }),
        await client.post(`${path}/convert`, { customerId: null, organisationId: null }),
      ];
      expect(responses.map(({ status }) => status)).toEqual(Array(7).fill(404));
    }
    expect((await otherManager.client.post(`${path}/assign`, { employeeId: otherManager.publicId })).status).toBe(404);
    expect((await otherManager.client.delete(path)).status).toBe(404);
    expect((await member.client.get(path)).body).toEqual(lead);
    expect(await actions(id)).toEqual(["lead.created"]);
  });

  it("does not show it as another lead or in the duplicate message", async () => {
    const { manager, member, stranger } = await teams();
    const { id, email } = await add(member, { name: "Hidden Person", company: "Hidden Company" });
    const refused = await stranger.client.post(LEADS, details({ email }));
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).not.toMatch(new RegExp(`Hidden|${id}|${email}|Test staff`));

    const own = await add(stranger, { email, anyway: true });
    expect(own.lead.others).toEqual([]);
    const admins = await admin();
    expect((await admins.client.get(own.path)).body.others).toMatchObject([{ id, name: "Hidden Person" }]);
    expect((await manager.client.get(`${LEADS}/${id}`)).body.others).toEqual([]);
  });

  it("needs the permission and the module", async () => {
    const { manager, member } = await teams();
    const { id, path } = await add(member);
    const outsider = await h.createStaff({ role: "manager", modules: ["orders"] });
    expect([(await outsider.client.get(LEADS)).status, (await outsider.client.get(path)).status, (await outsider.client.post(LEADS, details())).status]).toEqual([403, 403, 403]);
    expect((await h.client("staff").get(path)).status).toBe(401);
    expect([(await member.client.post(`${path}/assign`, { employeeId: null })).status, (await member.client.delete(path)).status]).toEqual([403, 403]);
    expect((await manager.client.delete(path)).status).toBe(204);
    expect(await db.lead.count({ where: { publicId: id } })).toBe(0);
  });
});

describe("adding a lead", () => {
  it("needs an email or phone, and a real product", async () => {
    const { client } = await admin();
    expect((await client.post(LEADS, details({ email: null }))).body.error.fields[0].path).toBe("email");
    expect((await client.post(LEADS, details({ productId: randomUUID() }))).body.error.fields[0].path).toBe("productId");
    expect((await client.post(LEADS, details({ source: "CONTACT_FORM" }))).status).toBe(400);
    const product = await h.createProduct();
    const { body } = await client.post(LEADS, details({ email: null, phone: "98765 01234", anyway: true, productId: product.publicId, note: "Called about prices" }));
    expect(body).toMatchObject({ phone: "+919876501234", status: "NEW", assignee: null, waitingSince: null, product: { id: product.publicId, name: product.name }, activities: [{ type: "CREATED", by: "Test admin", body: "Called about prices" }] });
  });

  it("warns about an open lead with the same email or phone, but not about a closed one", async () => {
    const staff = await admin();
    const [email, phone] = [newEmail(), newPhone()];
    const first = await add(staff, { email, phone });
    expect((await staff.client.post(LEADS, details({ email }))).status).toBe(409);
    expect((await staff.client.post(LEADS, details({ phone }))).status).toBe(409);
    const second = await add(staff, { phone, anyway: true });
    expect(second.lead.others).toMatchObject([{ id: first.id }]);
    for (const { path } of [first, second]) await staff.client.post(`${path}/status`, { status: "LOST", reason: "No budget" });
    await add(staff, { email, phone });
  });

  it("does not add the same person twice at the same moment", async () => {
    const staff = await admin();
    const body = details();
    const results = await Promise.all([1, 2, 3].map(() => staff.client.post(LEADS, body)));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });
});

it("finds leads by text, state and reminder", async () => {
  const staff = await admin();
  const company = `Company ${randomUUID()}`;
  const phone = newPhone();
  const [plain, planned, due, sooner] = [await add(staff, { company, phone }), await add(staff, { company, source: "EVENT" }), await add(staff, { company }), await add(staff, { company })];
  const remind = (id: string, hours: number) => db.lead.update({ where: { publicId: id }, data: { followUpAt: new Date(inHours(hours)) } });
  await remind(planned.id, 5);
  await remind(due.id, -1);
  await remind(sooner.id, -2);
  await wait(plain.id);
  await staff.client.post(`${plain.path}/assign`, { employeeId: staff.publicId });
  await staff.client.post(`${due.path}/status`, { status: "CONTACTED", reason: null });
  const find = async (query: string, q = company) => (await staff.client.get(`${LEADS}?q=${encodeURIComponent(q)}${query}`)).body.data.map(({ id }: { id: string }) => id);

  expect(await find("")).toEqual([sooner.id, due.id, planned.id, plain.id]);
  expect(await find("&followUp=due")).toEqual([sooner.id, due.id]);
  expect(await find("&followUp=planned")).toEqual([planned.id]);
  expect(await find("&waiting=true")).toEqual([plain.id]);
  expect(await find("&assigned=me")).toEqual([plain.id]);
  expect(await find("&assigned=none&source=EVENT")).toEqual([planned.id]);
  expect(await find("&status=CONTACTED")).toEqual([due.id]);
  expect(await find("", `0${phone.slice(3, 8)} ${phone.slice(8)}`)).toEqual([plain.id]);
  await staff.client.post(`${plain.path}/status`, { status: "LOST", reason: "Spam" });
  expect(await find("&open=true")).toEqual([sooner.id, due.id, planned.id]);
});

describe("working on a lead", () => {
  it("records what was corrected, and saves nothing when nothing changed", async () => {
    const staff = await admin();
    const { id, path, lead } = await add(staff);
    const product = await h.createProduct();
    expect(types((await staff.client.patch(path, edit(lead))).body)).toEqual(["CREATED"]);
    const { body } = await staff.client.patch(path, edit(lead, { name: "Asha Rao Patil", phone: "9876512345", productId: product.publicId }));
    expect(body).toMatchObject({ name: "Asha Rao Patil", phone: "+919876512345", product: { id: product.publicId } });
    expect(body.activities[1]).toMatchObject({
      type: "EDITED",
      by: "Test admin",
      data: { name: { from: "Asha Rao", to: "Asha Rao Patil" }, phone: { from: null, to: "+919876512345" }, product: { from: null, to: product.name } },
    });
    expect(Object.keys(body.activities[1].data)).toHaveLength(3);
    expect((await staff.client.patch(path, edit(body, { email: null, phone: null }))).body.error.fields[0].path).toBe("email");
    expect(await actions(id)).toEqual(["lead.created", "lead.edited"]);
  });

  it("clears the waiting mark when someone deals with it, not when it is assigned or corrected", async () => {
    const staff = await admin();
    const { id, path } = await add(staff);
    await wait(id);
    expect((await staff.client.post(`${path}/assign`, { employeeId: staff.publicId })).body.waitingSince).not.toBeNull();
    const current = (await staff.client.get(path)).body;
    expect((await staff.client.patch(path, edit(current, { company: "Rao Traders" }))).body.waitingSince).not.toBeNull();
    const steps = [
      () => staff.client.post(`${path}/notes`, { body: "Called" }),
      () => staff.client.post(`${path}/status`, { status: "CONTACTED", reason: null }),
      () => staff.client.put(`${path}/follow-up`, { at: inHours(1), note: null }),
      () => staff.client.post(`${path}/follow-up/done`, { note: null }),
      () => staff.client.post(`${path}/convert`, { customerId: null, organisationId: null }),
    ];
    for (const step of steps) {
      await wait(id);
      const { status, body } = await step();
      expect([status, body.waitingSince]).toEqual([200, null]);
    }
  });

  it("needs a reason for a lost lead, drops its reminder and can open it again", async () => {
    const { client, ...staff } = await admin();
    const { path } = await add({ client, ...staff });
    await client.put(`${path}/follow-up`, { at: inHours(1), note: "Call back" });
    expect((await client.post(`${path}/status`, { status: "LOST", reason: " " })).body.error.fields[0].path).toBe("reason");
    expect((await client.post(`${path}/status`, { status: "CONVERTED", reason: null })).status).toBe(400);
    expect((await client.post(`${path}/status`, { status: "LOST", reason: "Too expensive" })).body).toMatchObject({ status: "LOST", lostReason: "Too expensive", followUpAt: null, followUpNote: null });
    expect((await client.put(`${path}/follow-up`, { at: inHours(1), note: null })).status).toBe(409);
    expect((await client.post(`${path}/status`, { status: "LOST", reason: "Again" })).status).toBe(409);
    const { body } = await client.post(`${path}/status`, { status: "INTERESTED", reason: null });
    expect(body).toMatchObject({ status: "INTERESTED", lostReason: null });
    expect(body.activities.slice(-2)).toMatchObject([{ type: "STATUS", body: "Too expensive", data: { from: "NEW", to: "LOST" } }, { type: "STATUS", data: { from: "LOST", to: "INTERESTED" } }]);
  });

  it("has one open reminder, which a new one replaces", async () => {
    const { client, ...staff } = await admin();
    const { id, path } = await add({ client, ...staff });
    expect((await client.put(`${path}/follow-up`, { at: inHours(-1), note: null })).body.error.fields[0].path).toBe("at");
    expect((await client.post(`${path}/follow-up/done`, { note: null })).status).toBe(409);
    await client.put(`${path}/follow-up`, { at: inHours(1), note: "First" });
    await db.lead.update({ where: { publicId: id }, data: { followUpRemindedAt: new Date() } });
    const at = inHours(2);
    expect((await client.put(`${path}/follow-up`, { at, note: "Second" })).body).toMatchObject({ followUpAt: at, followUpNote: "Second" });
    expect((await db.lead.findUniqueOrThrow({ where: { publicId: id } })).followUpRemindedAt).toBeNull();
    const { body } = await client.post(`${path}/follow-up/done`, { note: "Spoke to them" });
    expect(body).toMatchObject({ followUpAt: null, followUpNote: null });
    expect(body.activities.slice(1)).toMatchObject([{ type: "REMINDER_SET", body: "First" }, { type: "REMINDER_SET", body: "Second", data: { at } }, { type: "REMINDER_DONE", body: "Spoke to them", data: { at } }]);
  });

  it("is given only to someone who may have it, and tells them each time", async () => {
    const { manager, otherManager, member } = await teams();
    const { path } = await add(manager);
    const assign = ({ client }: Staff, employeeId: string | null) => client.post(`${path}/assign`, { employeeId });
    const told = ({ email }: Staff) => db.notificationOutbox.count({ where: { recipient: email, template: "staff.lead_assigned" } });
    const noModule = await h.createStaff({ role: "staff", modules: ["orders"], managerId: manager.id });
    expect([(await assign(manager, otherManager.publicId)).status, (await assign(manager, noModule.publicId)).status]).toEqual([400, 400]);

    expect((await assign(manager, member.publicId)).body.assignee.id).toBe(member.publicId);
    await assign(manager, member.publicId);
    expect(await told(member)).toBe(1);
    expect((await member.client.get(path)).status).toBe(200);

    expect((await assign(manager, manager.publicId)).body.assignee.id).toBe(manager.publicId);
    expect([await told(manager), (await member.client.get(path)).status]).toEqual([0, 404]);
    await assign(manager, member.publicId);
    expect(await told(member)).toBe(2);
    const { body } = await assign(manager, null);
    expect(body.assignee).toBeNull();
    expect(types(body)).toEqual(["CREATED", ...Array(4).fill("ASSIGNED")]);
  });
});

describe("two employees at the same time", () => {
  it("keeps every note and status in the history", async () => {
    const [first, second] = [await admin(), await admin()];
    const { path } = await add(first);
    const results = await Promise.all([
      first.client.post(`${path}/notes`, { body: "One" }),
      second.client.post(`${path}/notes`, { body: "Two" }),
      first.client.post(`${path}/status`, { status: "CONTACTED", reason: null }),
      second.client.post(`${path}/status`, { status: "QUALIFIED", reason: null }),
      second.client.put(`${path}/follow-up`, { at: inHours(1), note: "Three" }),
    ]);
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    const { body } = await first.client.get(path);
    expect(types(body).sort()).toEqual(["CREATED", "NOTE", "NOTE", "REMINDER_SET", "STATUS", "STATUS"]);
    const moves = body.activities.filter(({ type }: { type: string }) => type === "STATUS").map(({ data }: { data: object }) => data);
    expect(moves[1].from).toBe(moves[0].to);
    expect(body).toMatchObject({ status: moves[1].to, followUpNote: "Three" });
  });

  it("does not let an old form undo a correction", async () => {
    const [first, second] = [await admin(), await admin()];
    const { path, lead } = await add(first);
    const results = await Promise.all([first.client.patch(path, edit(lead, { name: "Asha Patil" })), second.client.patch(path, edit(lead, { company: "Rao Traders" }))]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const saved = results.find(({ status }) => status === 200)!.body;
    expect((await first.client.get(path)).body).toEqual(saved);
  });

  it("converts once", async () => {
    const [first, second] = [await admin(), await admin()];
    const { path } = await add(first);
    const results = await Promise.all([first, second].map(({ client }) => client.post(`${path}/convert`, { customerId: null, organisationId: null })));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(types((await first.client.get(path)).body)).toEqual(["CREATED", "CONVERTED"]);
  });
});

describe("conversion", () => {
  const nothing = { customerId: null, organisationId: null };

  it("links the one account that matches and keeps the history", async () => {
    const [staff, customer] = [await admin(), await h.createCustomer()];
    const { id, path, lead } = await add(staff, { email: customer.email, note: "Wants 50 units" });
    expect(lead.matches).toEqual({ customers: [{ id: customer.publicId, name: customer.name, email: customer.email }], organisations: [] });
    await staff.client.put(`${path}/follow-up`, { at: inHours(1), note: "Call" });
    const { body } = await staff.client.post(`${path}/convert`, nothing);
    expect(body).toMatchObject({ status: "CONVERTED", customer: { id: customer.publicId }, organisation: null, followUpAt: null, matches: { customers: [], organisations: [] } });
    expect(body.convertedAt).not.toBeNull();
    expect(types(body)).toEqual(["CREATED", "REMINDER_SET", "CONVERTED"]);
    expect(body.activities[0].body).toBe("Wants 50 units");
    for (const [action, sent] of [["status", { status: "LOST", reason: "No" }], ["convert", nothing]] as const) expect((await staff.client.post(`${path}/${action}`, sent)).status).toBe(409);
    expect((await staff.client.put(`${path}/follow-up`, { at: inHours(1), note: null })).status).toBe(409);
    expect(await db.leadActivity.count({ where: { lead: { publicId: id } } })).toBe(3);
  });

  it("asks which account when two match", async () => {
    const [staff, byEmail, byPhone, phone] = [await admin(), await h.createCustomer(), await h.createCustomer(), newPhone()];
    await db.customer.update({ where: { id: byPhone.id }, data: { phone, verifiedPhone: phone } });
    const { path, lead } = await add(staff, { email: byEmail.email, phone });
    expect(lead.matches.customers.map(({ id }: { id: string }) => id)).toEqual([byEmail.publicId, byPhone.publicId]);
    expect((await staff.client.post(`${path}/convert`, nothing)).body.error.fields[0].path).toBe("customerId");
    expect((await staff.client.post(`${path}/convert`, { ...nothing, customerId: byPhone.publicId })).body).toMatchObject({ status: "CONVERTED", customer: { id: byPhone.publicId } });
  });

  it("offers approved businesses of that person or with that phone, and links the chosen one", async () => {
    const [staff, phone] = [await admin(), newPhone()];
    const gstin = () => `27${randomUUID().slice(0, 13).toUpperCase()}`;
    const approved = async (extra: object = {}) => {
      const row = await h.createOrganisation({ status: "APPROVED", gstin: gstin() });
      return db.organisation.update({ where: { id: row.id }, data: { contactPhone: newPhone(), ...extra }, include: { members: { include: { customer: true } } } });
    };
    const [owned, samePhone] = [await approved(), await approved({ contactPhone: phone })];
    await approved({ contactPhone: phone, status: "SUSPENDED" });
    const owner = owned.members[0]!.customer;
    const { path, lead } = await add(staff, { email: owner.email, phone });
    expect(lead.matches.organisations).toEqual([owned, samePhone].map(({ publicId, legalName }) => ({ id: publicId, name: legalName })));
    const { body } = await staff.client.post(`${path}/convert`, { customerId: null, organisationId: owned.publicId });
    expect(body).toMatchObject({ customer: { id: owner.publicId }, organisation: { id: owned.publicId, name: owned.legalName } });
  });

  it("refuses an account that does not match, and does not trust an unconfirmed email or phone", async () => {
    const [staff, other, unconfirmed, phone] = [await admin(), await h.createCustomer(), await h.createCustomer(), newPhone()];
    await db.customer.update({ where: { id: unconfirmed.id }, data: { emailVerifiedAt: null } });
    await db.customer.update({ where: { id: other.id }, data: { phone } });
    const business = await h.createOrganisation({ status: "APPROVED" });
    const { path, lead } = await add(staff, { email: unconfirmed.email, phone });
    expect(lead.matches).toEqual({ customers: [], organisations: [] });
    for (const [field, id] of [["customerId", other.publicId], ["customerId", unconfirmed.publicId], ["organisationId", business.publicId]] as const) {
      expect((await staff.client.post(`${path}/convert`, { ...nothing, [field]: id })).body.error.fields[0].path).toBe(field);
    }
    expect((await staff.client.get(path)).body.status).toBe("NEW");
    expect((await staff.client.post(`${path}/convert`, nothing)).body).toMatchObject({ status: "CONVERTED", customer: null, organisation: null });
  });

  it("keeps the account that sent a business application", async () => {
    const [staff, business] = [await admin(), await h.createOrganisation()];
    const { id, path } = await add(staff);
    await db.lead.update({ where: { publicId: id }, data: { customerId: business.owner.id, organisationId: business.id } });
    expect((await staff.client.post(`${path}/convert`, nothing)).body).toMatchObject({ customer: { id: business.owner.publicId }, organisation: { id: business.publicId } });
  });
});

it("leaves no personal details or written text in the audit log, also after deletion", async () => {
  const [staff, colleague] = [await admin(), await admin()];
  const { id, path, lead } = await add(staff, { name: "Zubeida Secretname", email: `zubeida-${randomUUID()}@shop.test`, phone: "9876598765", company: "Zubeida Stores", note: "Private one", anyway: true });
  await staff.client.patch(path, edit(lead, { name: "Zubeida Newname", email: newEmail() }));
  await staff.client.post(`${path}/notes`, { body: "Private two" });
  await staff.client.put(`${path}/follow-up`, { at: inHours(1), note: "Private three" });
  await staff.client.post(`${path}/follow-up/done`, { note: "Private four" });
  await staff.client.post(`${path}/assign`, { employeeId: colleague.publicId });
  await staff.client.post(`${path}/status`, { status: "LOST", reason: "Private five" });
  await staff.client.post(`${path}/convert`, { customerId: null, organisationId: null });
  const { id: leadId } = await db.lead.findUniqueOrThrow({ where: { publicId: id } });
  expect((await staff.client.delete(path)).status).toBe(204);

  expect([(await staff.client.get(path)).status, (await staff.client.delete(path)).status]).toEqual([404, 404]);
  expect(await db.leadActivity.count({ where: { leadId } })).toBe(0);
  const log = await h.audit(id);
  expect(log.map(({ action }) => action)).toEqual([
    "lead.created", "lead.edited", "lead.note_added", "lead.reminder_set", "lead.reminder_done", "lead.assigned", "lead.status_changed", "lead.converted", "lead.deleted",
  ]);
  expect(JSON.stringify(log.map(({ changes }) => changes))).not.toMatch(/zubeida|secretname|newname|private|shop\.test|\*\*\*|98765/i);
});
