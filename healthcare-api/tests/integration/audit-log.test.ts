import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { AREAS } from "../../src/modules/audit/admin-routes.js";
import { extraPermissions } from "./support/extra-permissions.js";
import { createHarness } from "./support/harness.js";

vi.mock("../../src/modules/access/staff-principal.js", async (original) => (await import("./support/extra-permissions.js")).withExtras(original));

const h = createHarness();
afterAll(h.close);
const { db } = h;
const LOGS = "/v1/admin/audit-logs";
const DAY = 86_400_000;

type Client = ReturnType<typeof h.client>;
type Entry = { id: string; at: string; actor: { type: string; id: string | null; name: string | null }; action: string; entity: { type: string; id: string | null }; changes: Record<string, unknown> | null; ip: string | null; userAgent: string | null; requestId: string | null };
const read = async (client: Client, query: Record<string, string | number>) => {
  const response = await client.get(`${LOGS}?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as { data: Entry[]; meta: { page: number; pageSize: number; total: number; more: boolean } };
};
const add = (row: Partial<Prisma.AuditLogCreateManyInput>) =>
  db.auditLog.create({ data: { actorType: "STAFF", action: "order.dispatched", entityType: "order", entityId: randomUUID(), ip: "203.0.113.9", userAgent: "Browser", requestId: randomUUID(), ...row } });

describe("who may open the log", () => {
  it("lets a Superadmin read and download, an Admin read, and nobody else anything", async () => {
    // One record only: the test files together may write more entries than a file can hold.
    const file = `${LOGS}/export?format=csv&entityId=${randomUUID()}`;
    const answers: Record<string, number[]> = {};
    for (const role of ["superadmin", "admin", "manager", "staff"] as const) {
      const { client } = await h.createStaff({ role, modules: ["audit"], twoFactor: true });
      answers[role] = [(await client.get(LOGS)).status, (await client.get(file)).status];
    }
    expect(answers).toEqual({ superadmin: [200, 200], admin: [200, 403], manager: [403, 403], staff: [403, 403] });
    for (const path of [LOGS, file]) expect((await h.client("staff").get(path)).status).toBe(401);
  });

  it("offers no way to change an entry, and reading adds none", async () => {
    const { client, publicId: actorId } = await h.createStaff({ role: "superadmin" });
    const { id } = await add({});
    for (const method of ["post", "put", "patch", "delete"] as const) {
      expect((await client.send(method, LOGS, {})).status).toBe(404);
      expect((await client.send(method, `${LOGS}/${id}`, {})).status).toBe(404);
    }
    // Other test files write to the log at the same time, so count this person's entries only.
    const before = await db.auditLog.count({ where: { actorId } });
    await read(client, {});
    await read(client, { area: "order", page: 2 });
    expect(await db.auditLog.count({ where: { actorId } })).toBe(before);
  });
});

describe("what an Admin may know of a Superadmin", () => {
  it("shows the name, but not where a Superadmin works from", async () => {
    const [admin, superadmin] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "superadmin" })];
    const organisation = await h.createOrganisation();
    const note = { note: "Please add the licence" };
    expect((await superadmin.client.post(`/v1/admin/organisations/${organisation.publicId}/request-information`, note)).status).toBe(200);
    const query = { entityId: organisation.publicId };

    const [seen] = (await read(admin.client, query)).data;
    expect(seen).toMatchObject({ action: "organisation.info_requested", actor: { type: "STAFF", id: superadmin.publicId, name: superadmin.name }, entity: { type: "organisation", id: organisation.publicId }, ip: null, userAgent: null });
    expect(seen!.changes).not.toBeNull();
    const [full] = (await read(superadmin.client, query)).data;
    expect(full).toMatchObject({ id: seen!.id, ip: superadmin.client.ip, changes: seen!.changes });
  });

  it("hides what happened to a Superadmin's account, whoever did it", async () => {
    const [admin, superadmin, second] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "superadmin" }), await h.createStaff({ role: "superadmin" })];
    // Someone guesses the password, and another Superadmin edits the account.
    const stranger = h.client("staff");
    expect((await stranger.post("/v1/admin/auth/login", { email: superadmin.email, password: "a wrong password" })).status).toBe(401);
    expect((await second.client.patch(`/v1/admin/employees/${superadmin.publicId}`, { name: "Another Name" })).status).toBe(200);
    const query = { entityId: superadmin.publicId };

    const hidden = (await read(admin.client, query)).data;
    expect(hidden.map(({ action }) => action)).toEqual(["employee.updated", "staff.login_failed"]);
    for (const entry of hidden) expect(entry).toMatchObject({ changes: null, ip: null, userAgent: null });
    const [updated, failed] = (await read(second.client, query)).data;
    expect(updated!.changes).toHaveProperty("name");
    expect(failed).toMatchObject({ actor: { type: "ANONYMOUS", id: null, name: null }, changes: { failures: 1 }, ip: stranger.ip });
  });

  it("shows an Admin everything about other employees", async () => {
    const [admin, manager] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "manager" })];
    expect((await admin.client.patch(`/v1/admin/employees/${manager.publicId}`, { phone: "9876543210" })).status).toBe(200);
    const [entry] = (await read(admin.client, { entityId: manager.publicId })).data;
    expect(entry).toMatchObject({ action: "employee.updated", ip: admin.client.ip, actor: { name: admin.name }, changes: { phone: { from: null, to: "***210" } } });
  });

  it("holds in a file too, when an Admin has been given the download", async () => {
    const [admin, superadmin] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "superadmin" })];
    const own = await add({ actorId: superadmin.publicId, action: "staff.two_factor_failed", entityType: "staff", entityId: superadmin.publicId, changes: { failures: 77 } });
    extraPermissions.set(admin.id, ["audit:export"]);
    const file = await admin.client.get(`${LOGS}/export?format=csv&entityId=${superadmin.publicId}`);
    // Nothing between the record and the request ID, and nothing after it.
    expect(file.text.split("\r\n")[1]).toMatch(new RegExp(`,staff,${superadmin.publicId},,${own.requestId},,$`));
  });
});

it("shows a customer by ID only", async () => {
  const [{ client }, customer] = [await h.createStaff({ role: "superadmin" }), await h.createCustomer({ name: "Unusual Customername" })];
  await customer.client.put("/v1/store/account/consents", { marketingEmail: true, marketingSms: false });
  const result = await read(client, { entityId: customer.publicId });
  expect(result.data).toMatchObject([{ actor: { type: "CUSTOMER", id: customer.publicId, name: null }, action: "customer.consents_changed", ip: customer.client.ip }]);
  expect(JSON.stringify(result)).not.toContain("Customername");
});

describe("filters", () => {
  it("finds entries by employee, area, action, record and kind of person", async () => {
    const [{ client }, employee] = [await h.createStaff({ role: "admin" }), await h.createStaff({ role: "manager" })];
    const [order, lead] = [randomUUID(), randomUUID()];
    const actorId = employee.publicId;
    const sent = await add({ actorId, entityId: order });
    const assigned = await add({ actorId, entityId: order, action: "order.assigned" });
    const noted = await add({ actorId, entityId: lead, entityType: "lead", action: "lead.note_added" });
    // Both begin with the same letters as another area.
    const priced = await add({ actorId, entityType: "price_list", action: "price_list.created" });
    const system = await add({ actorType: "SYSTEM", entityId: order, action: "order.expired" });
    const ids = async (query: object) => (await read(client, { ...query })).data.map(({ id }) => id);
    const list = (...rows: { id: bigint }[]) => rows.map(({ id }) => String(id));

    expect(await ids({ employee: actorId })).toEqual(list(priced, noted, assigned, sent));
    expect(await ids({ employee: actorId, area: "order" })).toEqual(list(assigned, sent));
    expect(await ids({ employee: actorId, area: "price" })).toEqual([]);
    expect(await ids({ employee: actorId, action: "order.dispatched" })).toEqual(list(sent));
    expect(await ids({ entityId: order })).toEqual(list(system, assigned, sent));
    expect(await ids({ entityId: order, actorType: "SYSTEM" })).toEqual(list(system));
    expect(await ids({ employee: actorId, actorType: "CUSTOMER" })).toEqual([]);
    expect(await ids({ entityId: randomUUID() })).toEqual([]);
    for (const query of ["area=unknown", "employee=x", "actorType=ROBOT", "from=yesterday"]) expect((await client.get(`${LOGS}?${query}`)).status, query).toBe(400);
  });

  it("counts days in India, shows 30 days without dates and refuses more than a year", async () => {
    const [{ client }, today, entityId] = [await h.createStaff({ role: "admin" }), indiaDate(), randomUUID()];
    // The first and the last moment of a day in India.
    const day = addDays(today, -40);
    const start = day.getTime() - 330 * 60_000;
    const inside = [await add({ entityId, createdAt: new Date(start) }), await add({ entityId, createdAt: new Date(start + DAY - 1) })].map(({ id }) => String(id));
    await add({ entityId, createdAt: new Date(start - 1) });
    await add({ entityId, createdAt: new Date(start + DAY) });
    const recent = await add({ entityId, createdAt: new Date(addDays(today, -29).getTime() - 330 * 60_000) });
    await add({ entityId, createdAt: new Date(addDays(today, -29).getTime() - 330 * 60_000 - 1) });

    const ids = async (query: object) => (await read(client, { entityId, ...query })).data.map(({ id }) => id);
    expect(await ids({ from: toDay(day), to: toDay(day) })).toEqual(inside.reverse());
    expect(await ids({})).toEqual([String(recent.id)]);
    expect(await ids({ from: toDay(addDays(today, -365)) })).toHaveLength(6);
    for (const [from, to] of [[toDay(addDays(today, -366)), toDay(today)], [toDay(today), toDay(day)]]) {
      expect((await client.get(`${LOGS}?from=${from}&to=${to}`)).body.error.fields[0].path).toBe("to");
    }
  });
});

it("gives pages without gaps, and stops counting at 10,000", async () => {
  const { client } = await h.createStaff({ role: "admin" });
  const employee = randomUUID();
  // All at the same moment, so only the ID decides the order.
  const createdAt = new Date();
  const rows = (length: number) => Array.from({ length }, () => ({ actorType: "STAFF" as const, actorId: employee, action: "stock.changed", entityType: "batch", entityId: employee, createdAt }));
  await db.auditLog.createMany({ data: rows(25) });
  const pages = [await read(client, { employee, page: 1, pageSize: 10 }), await read(client, { employee, page: 2, pageSize: 10 }), await read(client, { employee, page: 3, pageSize: 10 })];
  expect(pages.map(({ data }) => data.length)).toEqual([10, 10, 5]);
  expect(pages[0]!.meta).toEqual({ page: 1, pageSize: 10, total: 25, more: false });
  const ids = pages.flatMap(({ data }) => data.map(({ id }) => Number(id)));
  expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));

  await db.auditLog.createMany({ data: rows(9_975) });
  expect((await read(client, { employee })).meta).toMatchObject({ total: 10_000, more: false });
  await db.auditLog.createMany({ data: rows(1) });
  expect((await read(client, { employee })).meta).toMatchObject({ total: 10_000, more: true });
  expect((await read(client, { employee, page: 101, pageSize: 100 })).data).toEqual([]);
});

it("makes a file of the same entries and records the download", async () => {
  const [superadmin, employee] = [await h.createStaff({ role: "superadmin" }), await h.createStaff({ role: "manager" })];
  const at = new Date();
  const row = await add({ actorId: employee.publicId, changes: { reason: "=1+1" }, createdAt: at });
  await add({});
  const from = toDay(indiaDate());
  const file = await superadmin.client.get(`${LOGS}/export?format=csv&employee=${employee.publicId}&from=${from}`);
  expect(file.headers["content-disposition"]).toBe(`attachment; filename="healtheasy-audit-log-${from}-${from}.csv"`);
  const [heading, ...lines] = file.text.split("\r\n");
  expect(heading).toContain("Time in India,Done by,Name,ID,Action");
  const inIndia = new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace("T", " ");
  expect(lines).toEqual([`${inIndia},STAFF,${employee.name},${employee.publicId},order.dispatched,order,${row.entityId},"{""reason"":""=1+1""}",${row.requestId},203.0.113.9,Browser`]);

  expect((await superadmin.client.get(`${LOGS}/export?format=xlsx&employee=${employee.publicId}`)).headers["content-type"]).toContain("spreadsheetml");
  expect((await superadmin.client.get(`${LOGS}/export`)).status).toBe(400);
  const made = await db.auditLog.findMany({ where: { actorId: superadmin.publicId, action: "audit.exported" }, orderBy: { id: "asc" } });
  expect(made).toMatchObject([
    { entityType: "audit", entityId: null, changes: { employee: employee.publicId, from, to: from, format: "csv", rows: 1 } },
    { changes: { format: "xlsx", rows: 1 } },
  ]);
});

it("offers every area that the code writes", () => {
  const folder = "src/modules";
  const code = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts")).map((name) => readFileSync(`${folder}/${name}`, "utf8")).join("\n");
  // Actions look like "order.dispatched". Some names of form fields and messages look the same and are left out.
  const written = new Set([...code.matchAll(/"([a-z_]{3,})\.[a-z_]+"/g)].map(([, area]) => area!));
  for (const name of ["shipping", "business", "privacy"]) written.delete(name);
  expect([...written].filter((area) => !(AREAS as readonly string[]).includes(area))).toEqual([]);
});
