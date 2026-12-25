import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness, linkToken, PASSWORD } from "./support/harness.js";

const harness = createHarness();
const { db } = harness;
afterAll(harness.close);

const newEmail = () => `new-${randomUUID()}@shop.test`;
const registration = (email: string) => ({ name: "Asha Rao", email, password: PASSWORD, acceptTerms: true, marketingEmail: true });
const address = { name: "Asha Rao", phone: "98765 43210", line1: "12 MG Road", city: "Pune", stateCode: "27", pincode: "411001" };

describe("registration and email confirmation", () => {
  it("creates an account that works only after the link and password are both given", async () => {
    const email = newEmail();
    const client = harness.client("customer");
    expect((await client.post("/v1/store/auth/register", registration(email))).status).toBe(202);

    const customer = await db.customer.findUniqueOrThrow({ where: { email }, include: { consents: true } });
    expect(customer.emailVerifiedAt).toBeNull();
    expect(customer.passwordHash).toMatch(/^\$argon2id\$/);
    expect(customer.consents.filter(({ granted }) => granted).map(({ purpose }) => purpose).sort()).toEqual(["MARKETING_EMAIL", "PRIVACY_POLICY", "TERMS"]);

    const login = await client.post("/v1/store/auth/login", { email, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(client.cookies.size).toBe(0);

    // The login attempt sent a new link, and the newest one works.
    const token = linkToken(harness.lastEmailTo(email));
    expect((await client.post("/v1/store/auth/verify", { token, password: "someone else's password" })).status).toBe(401);
    const verified = await client.post("/v1/store/auth/verify", { token, password: PASSWORD });
    expect(verified.body).toEqual({ stage: "complete" });
    expect((await client.get("/v1/store/account")).body).toMatchObject({ email, name: "Asha Rao", business: null, phoneVerified: false });
    expect((await client.post("/v1/store/auth/verify", { token, password: PASSWORD })).status).toBe(400);

    const actions = (await harness.audit(customer.publicId)).map(({ action }) => action);
    expect(actions).toEqual(expect.arrayContaining(["customer.registered", "customer.login_failed", "customer.email_verified"]));
  });

  it("gives the same answer for a registered email and never changes that account", async () => {
    const existing = await harness.createCustomer();
    const client = harness.client("customer");
    const known = await client.post("/v1/store/auth/register", { ...registration(existing.email), password: "an attacker's password" });
    const unknown = await client.post("/v1/store/auth/register", registration(newEmail()));
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text]);
    const after = await db.customer.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.passwordHash).toBe(existing.passwordHash);
    expect(after.name).toBe(existing.name);
    expect(harness.lastEmailTo(existing.email)?.subject).toBe("You already have a Healtheasy account");
  });

  it("names each field that needs correcting", async () => {
    const response = await harness.client("customer").post("/v1/store/auth/register", { name: " ", email: "nope", password: "short", acceptTerms: false });
    expect(response.status).toBe(400);
    expect(response.body.error.fields.map(({ path }: { path: string }) => path).sort()).toEqual(["acceptTerms", "email", "name", "password"]);
  });
});

describe("login", () => {
  it("answers the same for a wrong password and an unknown email", async () => {
    const { email } = await harness.createCustomer();
    const client = harness.client("customer");
    const wrong = await client.post("/v1/store/auth/login", { email, password: "wrong password" });
    const unknown = await client.post("/v1/store/auth/login", { email: newEmail(), password: "wrong password" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("blocks after five mistakes, even with the right password, and records them", async () => {
    const { email, publicId } = await harness.createCustomer();
    const client = harness.client("customer");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await client.post("/v1/store/auth/login", { email, password: "wrong password" })).status).toBe(401);
    }
    expect((await client.post("/v1/store/auth/login", { email, password: PASSWORD })).status).toBe(429);
    const failures = (await harness.audit(publicId)).filter(({ action }) => action === "customer.login_failed");
    expect(failures).toHaveLength(5);
    expect(JSON.stringify(failures.map(({ changes }) => changes))).not.toContain(email);
  });

  it("needs a CSRF token for changes and ends the session on logout", async () => {
    const { client } = await harness.createCustomer();
    expect((await client.send("post", "/v1/store/auth/logout", undefined, { "X-CSRF-Token": "wrong" })).status).toBe(403);
    const session = client.cookies.get("healtheasy_customer")!;
    expect((await client.post("/v1/store/auth/logout")).status).toBe(204);
    expect(client.cookies.size).toBe(0);
    expect((await client.useSession(session).get("/v1/store/account")).status).toBe(401);
  });

  it("does not accept a customer session on admin routes", async () => {
    const { client } = await harness.createCustomer();
    client.cookies.set("healtheasy_staff", client.cookies.get("healtheasy_customer")!);
    expect((await client.get("/v1/admin/auth/session")).status).toBe(401);
  });
});

describe("passwords", () => {
  it("resets with a single-use link, ends every session and confirms the email", async () => {
    const customer = await harness.createCustomer();
    await db.customer.update({ where: { id: customer.id }, data: { emailVerifiedAt: null } });
    const client = harness.client("customer");
    expect((await client.post("/v1/store/auth/forgot-password", { email: customer.email })).status).toBe(202);
    const token = linkToken(harness.lastEmailTo(customer.email));
    const body = { token, password: "a brand new password" };
    expect((await client.post("/v1/store/auth/reset-password", body)).status).toBe(204);
    expect((await client.post("/v1/store/auth/reset-password", body)).status).toBe(400);
    expect((await customer.client.get("/v1/store/account")).status).toBe(401);
    expect((await client.post("/v1/store/auth/login", { email: customer.email, password: body.password })).status).toBe(200);
  });

  it("answers the same when a reset is asked for an unknown email", async () => {
    const email = newEmail();
    expect((await harness.client("customer").post("/v1/store/auth/forgot-password", { email })).status).toBe(202);
    expect(harness.lastEmailTo(email)).toBeUndefined();
  });

  it("changes the password only with the current one, and keeps only this session", async () => {
    const customer = await harness.createCustomer();
    const other = harness.client("customer");
    await other.post("/v1/store/auth/login", { email: customer.email, password: PASSWORD });

    const refused = await customer.client.post("/v1/store/account/password", { currentPassword: "wrong", newPassword: "a brand new password" });
    expect(refused.status).toBe(400);
    expect(refused.body.error.fields[0].path).toBe("currentPassword");

    expect((await customer.client.post("/v1/store/account/password", { currentPassword: PASSWORD, newPassword: "a brand new password" })).status).toBe(204);
    expect((await customer.client.get("/v1/store/account")).status).toBe(200);
    expect((await other.get("/v1/store/account")).status).toBe(401);
  });
});

describe("two-factor login", () => {
  it("covers setup, login with a code, single use, recovery codes and turning it off", async () => {
    const customer = await harness.createCustomer();
    const { client } = customer;
    expect((await client.post("/v1/store/account/two-factor", { password: "wrong" })).status).toBe(400);
    const setup = await client.post("/v1/store/account/two-factor", { password: PASSWORD });
    const { secret } = setup.body as { secret: string };
    expect(setup.body.uri).toContain(secret);
    const stored = await db.customerTotp.findUniqueOrThrow({ where: { ownerId: customer.id } });
    expect(stored.secretEncrypted).not.toContain(secret);

    expect((await client.post("/v1/store/account/two-factor/confirm", { code: "000000" })).status).toBe(400);
    const code = harness.codeFor(secret);
    const confirmed = await client.post("/v1/store/account/two-factor/confirm", { code });
    const codes = confirmed.body.recoveryCodes as string[];
    expect(new Set(codes).size).toBe(10);

    const second = harness.client("customer");
    expect((await second.post("/v1/store/auth/login", { email: customer.email, password: PASSWORD })).body).toEqual({ stage: "two_factor" });
    expect((await second.get("/v1/store/account")).status).toBe(401);
    expect((await second.get("/v1/store/auth/session")).body).toEqual({ stage: "two_factor" });
    expect((await second.post("/v1/store/auth/two-factor", { code })).status).toBe(400);
    const before = second.cookies.get("healtheasy_customer");
    expect((await second.post("/v1/store/auth/two-factor", { code: harness.codeFor(secret, 1) })).body).toEqual({ stage: "complete" });
    expect(second.cookies.get("healtheasy_customer")).not.toBe(before);
    expect((await second.get("/v1/store/account")).body.hasTwoFactor).toBe(true);

    const third = harness.client("customer");
    await third.post("/v1/store/auth/login", { email: customer.email, password: PASSWORD });
    expect((await third.post("/v1/store/auth/two-factor", { code: codes[0]!.toLowerCase() })).status).toBe(200);
    const off = { password: PASSWORD, code: codes[0]! };
    expect((await third.delete("/v1/store/account/two-factor", off)).status).toBe(400);
    expect((await third.delete("/v1/store/account/two-factor", { ...off, code: codes[1]! })).status).toBe(204);
    expect((await third.get("/v1/store/account")).body.hasTwoFactor).toBe(false);
  });
});

describe("profile and phone", () => {
  it("verifies a phone, and asks again when the number changes", async () => {
    const { client, publicId } = await harness.createCustomer();
    const number = `98${String(Date.now()).slice(-8)}`;
    expect((await client.post("/v1/store/account/phone/send-code")).status).toBe(409);
    expect((await client.patch("/v1/store/account", { phone: `0${number}` })).body).toMatchObject({ phone: `+91${number}`, phoneVerified: false });
    expect((await client.post("/v1/store/account/phone/send-code")).status).toBe(202);
    const code = /^\d{6}/.exec(harness.texts.findLast(({ to }) => to === `+91${number}`)!.text)![0];
    const wrong = code === "123456" ? "654321" : "123456";
    expect((await client.post("/v1/store/account/phone/verify", { code: wrong })).status).toBe(400);
    expect((await client.post("/v1/store/account/phone/verify", { code })).status).toBe(204);
    expect((await client.get("/v1/store/account")).body.phoneVerified).toBe(true);

    const other = await harness.createCustomer();
    await other.client.patch("/v1/store/account", { phone: number });
    await other.client.post("/v1/store/account/phone/send-code");
    const otherCode = /^\d{6}/.exec(harness.texts.at(-1)!.text)![0];
    expect((await other.client.post("/v1/store/account/phone/verify", { code: otherCode })).status).toBe(409);

    expect((await client.patch("/v1/store/account", { phone: "9123456780" })).body.phoneVerified).toBe(false);
    expect(JSON.stringify(await harness.audit(publicId), (_key, value) => (typeof value === "bigint" ? Number(value) : value))).not.toContain(number);
  });

  it("stops guessing after five wrong codes", async () => {
    const { client } = await harness.createCustomer();
    await client.patch("/v1/store/account", { phone: "9811111111" });
    await client.post("/v1/store/account/phone/send-code");
    const code = /^\d{6}/.exec(harness.texts.at(-1)!.text)![0];
    const wrong = code === "123456" ? "654321" : "123456";
    for (let attempt = 0; attempt < 5; attempt += 1) await client.post("/v1/store/account/phone/verify", { code: wrong });
    expect((await client.post("/v1/store/account/phone/verify", { code })).status).toBe(400);
  });
});

describe("sessions", () => {
  it("lists devices and ends only the customer's own", async () => {
    const customer = await harness.createCustomer();
    const stranger = await harness.createCustomer();
    const other = harness.client("customer");
    await other.post("/v1/store/auth/login", { email: customer.email, password: PASSWORD });
    const { data } = (await customer.client.get("/v1/store/account/sessions")).body as { data: { id: string; current: boolean }[] };
    expect(data).toHaveLength(2);
    const target = data.find(({ current }) => !current)!;
    expect((await stranger.client.delete(`/v1/store/account/sessions/${target.id}`)).status).toBe(404);
    expect((await customer.client.delete(`/v1/store/account/sessions/${target.id}`)).status).toBe(204);
    expect((await other.get("/v1/store/account")).status).toBe(401);
  });
});

describe("addresses", () => {
  it("keeps exactly one default and hides addresses from other customers", async () => {
    const { client } = await harness.createCustomer();
    const stranger = await harness.createCustomer();
    const first = (await client.post("/v1/store/account/addresses", address)).body;
    expect(first).toMatchObject({ isDefault: true, phone: "+919876543210", line2: null });
    const second = (await client.post("/v1/store/account/addresses", { ...address, city: "Mumbai", pincode: "400001", isDefault: true })).body;
    const defaults = async () => ((await client.get("/v1/store/account/addresses")).body.data as { id: string; isDefault: boolean }[]).filter(({ isDefault }) => isDefault);
    expect(await defaults()).toMatchObject([{ id: second.id }]);

    expect((await stranger.client.patch(`/v1/store/account/addresses/${second.id}`, address)).status).toBe(404);
    expect((await stranger.client.delete(`/v1/store/account/addresses/${second.id}`)).status).toBe(404);

    expect((await client.delete(`/v1/store/account/addresses/${second.id}`)).status).toBe(204);
    expect(await defaults()).toMatchObject([{ id: first.id }]);
  });

  it("checks the PIN code and state, and stops at twenty", async () => {
    const { client, id } = await harness.createCustomer();
    const invalid = await client.post("/v1/store/account/addresses", { ...address, pincode: "011001", stateCode: "99" });
    expect(invalid.body.error.fields.map(({ path }: { path: string }) => path).sort()).toEqual(["pincode", "stateCode"]);
    await db.customerAddress.createMany({ data: Array.from({ length: 19 }, () => ({ ...address, customerId: id })) });
    const results = await Promise.all([1, 2, 3].map(() => client.post("/v1/store/account/addresses", address)));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });
});

describe("privacy", () => {
  it("records a consent only when the choice changes, and keeps the history", async () => {
    const { client, id } = await harness.createCustomer();
    const choose = (marketingEmail: boolean) => client.put("/v1/store/account/consents", { marketingEmail, marketingSms: false });
    await choose(true);
    await choose(true);
    const latest = await choose(false);
    expect(latest.body.data.find(({ purpose }: { purpose: string }) => purpose === "MARKETING_EMAIL").granted).toBe(false);
    expect((await db.consent.findMany({ where: { customerId: id }, orderBy: { id: "asc" } })).map(({ granted }) => granted)).toEqual([true, false]);
    await expect(db.consent.deleteMany({ where: { customerId: id } })).rejects.toThrow(/denied/i);
  });

  it("accepts one open request of each type, due in 30 days", async () => {
    const { client } = await harness.createCustomer();
    expect((await client.post("/v1/store/privacy-requests", { type: "CORRECTION" })).body.error.fields[0].path).toBe("details");
    const results = await Promise.all([1, 2].map(() => client.post("/v1/store/privacy-requests", { type: "DELETION" })));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    const [saved] = (await client.get("/v1/store/privacy-requests")).body.data;
    expect(Math.round((Date.parse(saved.dueAt) - Date.parse(saved.createdAt)) / 86_400_000)).toBe(30);
  });
});

describe("logs", () => {
  it("hold no passwords, tokens or emails from these tests", () => {
    const text = harness.logs.join("");
    expect(text).toContain("/v1/store/auth/login");
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain("@shop.test");
    for (const { text: message } of harness.emails) {
      const token = /token=([\w-]+)/.exec(message)?.[1];
      if (token) expect(text).not.toContain(token);
    }
  });
});
