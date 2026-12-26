import { afterAll, describe, expect, it } from "vitest";
import { createHarness, linkToken, PASSWORD } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);

describe("staff login", () => {
  it("needs a password and a code, and replaces the session in between", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const browser = h.client("staff");
    const first = await browser.post("/v1/admin/auth/login", { email: admin.email.toUpperCase(), password: PASSWORD });
    expect(first.body).toEqual({ stage: "two_factor" });
    const cookie = String(first.headers["set-cookie"]);
    expect(cookie).toMatch(/healtheasy_staff=[^;]+;.*HttpOnly; SameSite=Lax/);

    const half = await browser.get("/v1/admin/auth/session");
    expect(half.body).toMatchObject({ stage: "two_factor", permissions: [] });
    expect((await browser.get("/v1/admin/employees")).status).toBe(401);
    // Someone with only the password must not be able to replace the authenticator app.
    expect((await browser.post("/v1/admin/auth/two-factor/setup")).status).toBe(409);

    const before = browser.cookies.get("healtheasy_staff")!;
    expect((await browser.post("/v1/admin/auth/two-factor", { code: h.codeFor(admin.secret) })).body).toEqual({ stage: "complete" });
    expect(browser.cookies.get("healtheasy_staff")).not.toBe(before);
    expect((await browser.get("/v1/admin/employees")).status).toBe(200);
    expect((await h.client("staff").useSession(before).get("/v1/admin/auth/session")).status).toBe(401);
  });

  it("accepts each code once", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const code = h.codeFor(admin.secret);
    const [a, b] = await Promise.all([
      admin.client.post("/v1/admin/auth/two-factor", { code }),
      h.client("staff").useSession(admin.client.cookies.get("healtheasy_staff")!).post("/v1/admin/auth/two-factor", { code }),
    ]);
    expect([a.status, b.status].filter((status) => status === 200)).toHaveLength(1);
  });

  it("makes a required role set up 2FA first, then gives single-use recovery codes", async () => {
    const manager = await h.createStaff({ role: "manager", modules: ["employees"], twoFactor: false });
    const { client } = manager;
    expect((await client.get("/v1/admin/auth/session")).body.stage).toBe("two_factor_setup");
    expect((await client.get("/v1/admin/employees")).status).toBe(401);

    const { body: setup } = await client.post("/v1/admin/auth/two-factor/setup");
    const stored = await h.db.staffTotp.findUniqueOrThrow({ where: { ownerId: manager.id } });
    expect(stored.secretEncrypted).not.toContain(setup.secret);
    expect((await client.post("/v1/admin/auth/two-factor/confirm", { code: "000000" })).status).toBe(400);
    const { body } = await client.post("/v1/admin/auth/two-factor/confirm", { code: h.codeFor(setup.secret) });
    expect(body.recoveryCodes).toHaveLength(10);
    expect((await client.get("/v1/admin/employees")).status).toBe(200);
    const saved = await h.db.staffRecoveryCode.findMany({ where: { ownerId: manager.id } });
    expect(JSON.stringify(saved, (_key, value) => (typeof value === "bigint" ? String(value) : value))).not.toContain(body.recoveryCodes[0].replaceAll("-", ""));

    const login = async () => {
      const browser = h.client("staff");
      await browser.post("/v1/admin/auth/login", { email: manager.email, password: PASSWORD });
      return browser.post("/v1/admin/auth/two-factor", { code: body.recoveryCodes[0].toLowerCase() });
    };
    expect((await login()).status).toBe(200);
    expect((await login()).status).toBe(400);
    expect((await h.audit(manager.publicId)).map(({ action }) => action)).toContain("staff.recovery_code_used");
  });

  it("gives the same answer for a wrong password and an unknown email, blocks both, and records it", async () => {
    const person = await h.createStaff({ role: "staff" });
    for (const email of [person.email, "nobody@staff.test"]) {
      const statuses = [];
      for (let i = 0; i < 6; i += 1) {
        const response = await h.client("staff").post("/v1/admin/auth/login", { email, password: "wrong password" });
        statuses.push(`${response.status} ${response.body.error.message}`);
      }
      expect(new Set(statuses.slice(0, 5))).toEqual(new Set(["401 The email or password is not correct."]));
      expect(statuses[5]).toMatch(/^429/);
    }
    // While blocked, even the right password is refused.
    expect((await h.client("staff").post("/v1/admin/auth/login", { email: person.email, password: PASSWORD })).status).toBe(429);
    const failures = (await h.audit(person.publicId)).filter(({ action }) => action === "staff.login_failed");
    expect(failures).toHaveLength(5);
    expect(JSON.stringify(failures.map(({ changes }) => changes))).not.toContain(person.email);
  });

  it("limits guesses at the 2FA code", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const statuses = [];
    for (let i = 0; i < 6; i += 1) statuses.push((await admin.client.post("/v1/admin/auth/two-factor", { code: "not-a-code" })).status);
    expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
  });

  it("counts guesses sent at the same moment one by one", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const token = admin.client.cookies.get("healtheasy_staff")!;
    const together = (send: () => Promise<{ status: number }>) => Promise.all(Array.from({ length: 15 }, send)).then((all) => all.map(({ status }) => status));
    const codes = await together(() => h.client("staff").useSession(token).post("/v1/admin/auth/two-factor", { code: "not-a-code" }));
    expect(codes.filter((status) => status === 400)).toHaveLength(5);
    const passwords = await together(() => h.client("staff").post("/v1/admin/auth/login", { email: admin.email, password: "wrong password" }));
    expect(passwords.filter((status) => status === 401)).toHaveLength(5);
    expect(new Set([...codes, ...passwords])).toEqual(new Set([400, 401, 429]));
  });

  it("ends idle, expired and logged-out sessions", async () => {
    for (const change of [{ lastSeenAt: new Date(Date.now() - 31 * 60_000) }, { expiresAt: new Date(Date.now() - 1) }]) {
      const person = await h.createStaff({ role: "admin" });
      expect((await person.client.get("/v1/admin/auth/session")).status).toBe(200);
      await h.db.staffSession.updateMany({ where: { ownerId: person.id }, data: change });
      expect((await person.client.get("/v1/admin/auth/session")).status).toBe(401);
    }
    const person = await h.createStaff({ role: "admin" });
    const token = person.client.cookies.get("healtheasy_staff")!;
    expect((await person.client.post("/v1/admin/auth/logout")).status).toBe(204);
    expect(person.client.cookies.size).toBe(0);
    expect((await h.client("staff").useSession(token).get("/v1/admin/auth/session")).status).toBe(401);
  });

  it("refuses a change without the CSRF token", async () => {
    const person = await h.createStaff({ role: "admin" });
    const response = await person.client.send("post", "/v1/admin/auth/logout", undefined, { "X-CSRF-Token": "0".repeat(64) });
    expect(response.status).toBe(403);
    expect((await person.client.get("/v1/admin/auth/session")).status).toBe(200);
  });

  it("does not accept a customer session as a staff session", async () => {
    const customer = await h.createCustomer();
    const token = customer.client.cookies.get("healtheasy_customer")!;
    expect((await h.client("staff").useSession(token).get("/v1/admin/auth/session")).status).toBe(401);
  });

  it("resets a password with a single-use link, ends sessions, and says nothing about unknown emails", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const visitor = h.client("staff");
    expect((await visitor.post("/v1/admin/auth/forgot-password", { email: "nobody@staff.test" })).status).toBe(202);
    expect(h.lastEmailTo("nobody@staff.test")).toBeUndefined();
    expect((await visitor.post("/v1/admin/auth/forgot-password", { email: admin.email })).status).toBe(202);
    const token = linkToken(h.lastEmailTo(admin.email));

    expect((await visitor.post("/v1/admin/auth/reset-password", { token, password: "short" })).body.error.fields[0].path).toBe("password");
    expect((await visitor.post("/v1/admin/auth/reset-password", { token, password: "another long password" })).status).toBe(204);
    expect((await visitor.post("/v1/admin/auth/reset-password", { token, password: "another long password" })).status).toBe(400);
    expect((await admin.client.get("/v1/admin/auth/session")).status).toBe(401);
    // A new password does not get around 2FA.
    expect((await visitor.post("/v1/admin/auth/login", { email: admin.email, password: "another long password" })).body.stage).toBe("two_factor");
  });

  it("sends one person no more than five reset links in an hour", async () => {
    const admin = await h.createStaff({ role: "admin" });
    for (let i = 0; i < 7; i += 1) await h.client("staff").post("/v1/admin/auth/forgot-password", { email: admin.email });
    expect(h.emails.filter(({ to }) => to === admin.email)).toHaveLength(5);
  });

  it("keeps passwords, codes and tokens out of logs, the database and audit records", async () => {
    const admin = await h.createStaff({ role: "admin" });
    const browser = h.client("staff");
    await browser.post("/v1/admin/auth/login", { email: admin.email, password: PASSWORD });
    const token = browser.cookies.get("healtheasy_staff")!;
    const code = h.codeFor(admin.secret);
    await browser.post("/v1/admin/auth/two-factor", { code });
    const everything = h.logs.join("") + JSON.stringify((await h.db.auditLog.findMany()).map(({ changes }) => changes));
    for (const secret of [PASSWORD, token, admin.secret, browser.cookies.get("healtheasy_staff")!]) expect(everything).not.toContain(secret);
    expect(await h.db.staffSession.count({ where: { tokenHash: token } })).toBe(0);
  });
});
