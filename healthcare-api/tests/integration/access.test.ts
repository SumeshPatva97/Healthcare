import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allRoutes } from "../../src/http/app.js";
import { defaultPermissions, MODULE_KEYS, ROLE_KEYS, type ModuleKey, type RoleKey } from "../../src/modules/access/catalogue.js";
import { createHarness, linkToken, PASSWORD } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
type Staff = Awaited<ReturnType<typeof h.createStaff>>;

describe("every admin route against every role", () => {
  const routes = allRoutes(h.services).filter(({ path, access }) => path.startsWith("/v1/admin/") && access.kind === "staff");
  const people = new Map<string, Staff>();
  beforeAll(async () => {
    for (const role of ROLE_KEYS) {
      people.set(`${role} with modules`, await h.createStaff({ role, modules: MODULE_KEYS, twoFactor: true }));
      people.set(`${role} without modules`, await h.createStaff({ role, twoFactor: true }));
    }
  });

  it("covers the routes built so far", () => expect(routes.length).toBeGreaterThan(20));

  it.each(routes.map((route) => [`${route.method.toUpperCase()} ${route.path}`, route] as const))("%s", async (_name, route) => {
    if (route.access.kind !== "staff") throw new Error("Unexpected access");
    const { permission } = route.access;
    // The records do not exist, so an allowed request ends in 400 or 404 and changes nothing.
    const path = route.path.replace("/roles/{id}", "/roles/unknown").replaceAll(/\{\w+\}/g, () => randomUUID());
    expect((await h.client("staff").send(route.method, path)).status, "without login").toBe(401);

    for (const [name, person] of people) {
      const role = name.split(" ")[0] as RoleKey;
      const hasModule = role === "superadmin" || role === "admin" || !name.includes("without");
      const allowed = defaultPermissions(role).includes(permission) && hasModule;
      const { status } = await person.client.send(route.method, path);
      if (allowed) expect([200, 400, 404], `${name}: ${status} ${status >= 500 ? h.logs.at(-1) : ""}`).toContain(status);
      else expect(status, name).toBe(403);
    }
  });
});

describe("records inside and outside someone's scope", () => {
  it("shows Staff their own, Managers their team's and unassigned, Admins everything", async () => {
    const modules: ModuleKey[] = ["organisations"];
    const manager = await h.createStaff({ role: "manager", modules });
    const member = await h.createStaff({ role: "staff", modules, managerId: manager.id });
    const outsider = await h.createStaff({ role: "staff", modules });
    const admin = await h.createStaff({ role: "admin" });
    const businesses = {
      manager: await h.createOrganisation({ assignedStaffId: manager.id }),
      member: await h.createOrganisation({ assignedStaffId: member.id }),
      outsider: await h.createOrganisation({ assignedStaffId: outsider.id }),
      nobody: await h.createOrganisation(),
    };
    const expected: [string, Staff, (keyof typeof businesses)[]][] = [
      ["manager", manager, ["manager", "member", "nobody"]],
      ["member", member, ["member"]],
      ["outsider", outsider, ["outsider"]],
      ["admin", admin, ["manager", "member", "outsider", "nobody"]],
    ];
    for (const [name, person, visible] of expected) {
      const { body } = await person.client.get("/v1/admin/organisations?pageSize=100");
      const listed = body.data.map(({ id }: { id: string }) => id);
      for (const [key, business] of Object.entries(businesses)) {
        const inScope = visible.includes(key as never);
        expect(listed.includes(business.publicId), `${name} lists ${key}`).toBe(inScope);
        const path = `/v1/admin/organisations/${business.publicId}`;
        expect((await person.client.get(path)).status, `${name} opens ${key}`).toBe(inScope ? 200 : 404);
        if (!inScope) {
          expect((await person.client.post(`${path}/request-information`, { note: "Hello" })).status).toBe(404);
          expect((await person.client.post(`${path}/documents/${business.documents[0]!.publicId}/link`)).status).toBe(404);
        }
      }
    }
    // A Manager can hand work to their team only.
    const assign = `/v1/admin/organisations/${businesses.nobody.publicId}/assign`;
    expect((await manager.client.post(assign, { employeeId: outsider.publicId })).status).toBe(400);
    expect((await manager.client.post(assign, { employeeId: member.publicId })).body.assignee.id).toBe(member.publicId);
  });
});

describe("employees", () => {
  it("invites someone who chooses a password and sees nothing until modules are assigned", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const superadmin = await h.createStaff({ role: "superadmin" });
    const email = `new-${randomUUID()}@staff.test`;
    const invited = await admin.client.post("/v1/admin/employees", { email, name: "New Person", role: "staff", phone: "98765 43210" });
    expect(invited.status).toBe(201);
    expect(invited.body).toMatchObject({ status: "INVITED", phone: "+919876543210", modules: [] });
    expect((await admin.client.post("/v1/admin/employees", { email, name: "Again", role: "staff" })).body.error.fields[0].path).toBe("email");

    const first = linkToken(h.lastEmailTo(email));
    await admin.client.post(`/v1/admin/employees/${invited.body.id}/resend-invite`);
    const visitor = h.client("staff");
    expect((await visitor.post("/v1/admin/auth/accept-invite", { token: first, password: PASSWORD })).status).toBe(400);
    expect((await visitor.post("/v1/admin/auth/accept-invite", { token: linkToken(h.lastEmailTo(email)), password: PASSWORD })).status).toBe(204);
    expect((await visitor.post("/v1/admin/auth/login", { email, password: PASSWORD })).body.stage).toBe("complete");
    expect((await visitor.get("/v1/admin/auth/session")).body.permissions).toEqual([]);
    expect((await visitor.get("/v1/admin/organisations")).status).toBe(403);

    const modules = `/v1/admin/employees/${invited.body.id}/modules`;
    expect((await admin.client.put(modules, { modules: ["organisations"] })).status).toBe(403);
    expect((await superadmin.client.put(modules, { modules: ["organisations"] })).status).toBe(200);
    // The change applies to the session that is already open.
    expect((await visitor.get("/v1/admin/organisations")).status).toBe(200);
  });

  it("stops an Admin from touching Admins and Superadmins, and hides Superadmin details", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const superadmin = await h.createStaff({ role: "superadmin" });
    const other = await h.createStaff({ role: "admin" });
    const email = `x-${randomUUID()}@staff.test`;
    for (const role of ["admin", "superadmin"]) {
      expect((await admin.client.post("/v1/admin/employees", { email, name: "X", role })).status).toBe(400);
    }
    for (const target of [superadmin, other]) {
      const path = `/v1/admin/employees/${target.publicId}`;
      expect((await admin.client.patch(path, { name: "Changed" })).status).toBe(403);
      expect((await admin.client.post(`${path}/disable`)).status).toBe(403);
    }
    const view = await admin.client.get(`/v1/admin/employees/${superadmin.publicId}`);
    expect(view.body).toMatchObject({ name: superadmin.name, email: null, status: null });
    const search = await admin.client.get(`/v1/admin/employees?q=${encodeURIComponent(superadmin.email)}`);
    expect(search.body.data).toEqual([]);
  });

  it("ends every session at once when an account is disabled", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const person = await h.createStaff({ role: "manager", modules: ["employees"] });
    expect((await person.client.get("/v1/admin/employees")).status).toBe(200);
    expect((await superadmin.client.post(`/v1/admin/employees/${person.publicId}/disable`)).body.status).toBe("DISABLED");
    expect((await person.client.get("/v1/admin/employees")).status).toBe(401);
    expect((await h.client("staff").post("/v1/admin/auth/login", { email: person.email, password: PASSWORD })).status).toBe(401);
    expect((await h.audit(person.publicId)).map(({ action, actorId }) => [action, actorId])).toContainEqual(["employee.disabled", superadmin.publicId]);
  });

  it("does not let anyone change their own access", async () => {
    const me = await h.createStaff({ role: "superadmin" });
    const path = `/v1/admin/employees/${me.publicId}`;
    expect((await me.client.put(`${path}/role`, { role: "staff" })).status).toBe(403);
    expect((await me.client.put(`${path}/modules`, { modules: ["orders"] })).status).toBe(403);
    expect((await me.client.post(`${path}/disable`)).status).toBe(403);
  });

  it("always keeps one active Superadmin, even when two disable each other together", async () => {
    await h.db.staffUser.updateMany({ where: { role: { key: "superadmin" } }, data: { status: "DISABLED" } });
    const a = await h.createStaff({ role: "superadmin" });
    const b = await h.createStaff({ role: "superadmin" });
    await Promise.all([a.client.post(`/v1/admin/employees/${b.publicId}/disable`), b.client.put(`/v1/admin/employees/${a.publicId}/role`, { role: "staff" })]);
    expect(await h.db.staffUser.count({ where: { status: "ACTIVE", role: { key: "superadmin" } } })).toBe(1);
  });

  it("removes 2FA only with a reason and a recent code, and forces a new setup", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const person = await h.createStaff({ role: "manager" });
    const path = `/v1/admin/employees/${person.publicId}/reset-two-factor`;
    expect((await superadmin.client.post(path, {})).status).toBe(400);

    await h.db.staffSession.updateMany({ where: { ownerId: superadmin.id }, data: { twoFactorAt: new Date(Date.now() - 11 * 60_000) } });
    const stale = await superadmin.client.post(path, { reason: "Lost phone, checked by video call" });
    expect([stale.status, stale.body.error.code]).toEqual([403, "REAUTHENTICATION_REQUIRED"]);
    await superadmin.client.post("/v1/admin/auth/two-factor", { code: h.codeFor(superadmin.secret) });
    expect((await superadmin.client.post(path, { reason: "Lost phone, checked by video call" })).status).toBe(204);

    expect((await person.client.get("/v1/admin/auth/session")).status).toBe(401);
    expect((await h.client("staff").post("/v1/admin/auth/login", { email: person.email, password: PASSWORD })).body.stage).toBe("two_factor_setup");
  });
});

describe("permission matrix", () => {
  it("applies a change to open sessions and records what was added and removed", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const staff = await h.createStaff({ role: "staff", modules: ["organisations"] });
    const path = "/v1/admin/roles/staff/permissions";
    const original = defaultPermissions("staff");
    try {
      const without = original.filter((key) => key !== "organisations:read");
      expect((await superadmin.client.put(path, { permissions: without })).status).toBe(200);
      expect((await staff.client.get("/v1/admin/organisations")).status).toBe(403);
      expect((await h.audit("staff")).at(-1)?.changes).toEqual({ added: [], removed: ["organisations:read"] });
    } finally {
      await superadmin.client.put(path, { permissions: original });
    }
    expect((await staff.client.get("/v1/admin/organisations")).status).toBe(200);
  });

  it("protects the Superadmin role and its permissions", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    expect((await superadmin.client.put("/v1/admin/roles/superadmin/permissions", { permissions: [] })).status).toBe(403);
    expect((await superadmin.client.put("/v1/admin/roles/superadmin/two-factor-policy", { required: false })).status).toBe(403);
    expect((await superadmin.client.put("/v1/admin/roles/admin/permissions", { permissions: ["roles:update"] })).status).toBe(403);
  });

  it("asks people to set up 2FA as soon as their role needs it", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const staff = await h.createStaff({ role: "staff", modules: ["organisations"] });
    const path = "/v1/admin/roles/staff/two-factor-policy";
    try {
      await superadmin.client.put(path, { required: true });
      expect((await staff.client.get("/v1/admin/organisations")).status).toBe(401);
      expect((await staff.client.get("/v1/admin/auth/session")).body.stage).toBe("two_factor_setup");
    } finally {
      await superadmin.client.put(path, { required: false });
    }
  });
});

describe("audit", () => {
  it("saves nothing when the audit record cannot be saved", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const person = await h.createStaff({ role: "staff" });
    // The request ID is longer than its column, so only the audit insert fails.
    const guardless = h.services.db.$transaction(async (tx) => {
      const { writeAudit } = await import("../../src/modules/audit/audit.js");
      await tx.staffUser.update({ where: { id: person.id }, data: { name: "Changed" } });
      await writeAudit(tx, { requestId: "x".repeat(100), ip: null, userAgent: null }, { actor: { type: "STAFF", id: superadmin.publicId }, action: "test", entity: { type: "staff" } });
    });
    await expect(guardless).rejects.toThrow();
    expect((await h.db.staffUser.findUniqueOrThrow({ where: { id: person.id } })).name).toBe(person.name);
  });
});
