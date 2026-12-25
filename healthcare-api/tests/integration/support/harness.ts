import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../../src/http/app.js";
import { createKeys, randomToken, sha256 } from "../../../src/lib/crypto.js";
import { createDatabase } from "../../../src/lib/dependencies.js";
import type { DocumentStore } from "../../../src/lib/document-store.js";
import { createLogger } from "../../../src/lib/logger.js";
import type { Email, Sms } from "../../../src/lib/messenger.js";
import { hashPassword } from "../../../src/lib/password.js";
import { createMemoryRateLimiter } from "../../../src/lib/rate-limit.js";
import { createBackground, type Services } from "../../../src/lib/services.js";
import { currentStep, totpCode } from "../../../src/lib/totp.js";
import type { ModuleKey, RoleKey } from "../../../src/modules/access/catalogue.js";
import type { Realm } from "../../../src/modules/identity/realm.js";
import { csrfToken } from "../../../src/modules/identity/sessions.js";
import { testDatabaseUrls } from "./test-env.js";

export const PASSWORD = "a long test password";
const INTERNAL_KEY = "c".repeat(64);
const hashed = hashPassword(PASSWORD);

type Method = "get" | "post" | "put" | "patch" | "delete";

export function createHarness() {
  const db = createDatabase(testDatabaseUrls().app);
  const logs: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void logs.push(line) });
  const emails: Email[] = [];
  const texts: Sms[] = [];
  const files = new Map<string, Buffer>();
  const documents: DocumentStore = {
    put: async (key, data) => void files.set(key, data),
    async get(key) {
      const file = files.get(key);
      if (!file) throw new Error("No such file");
      return file;
    },
  };
  const background = createBackground(logger);
  const keys = createKeys({ signingKey: "a".repeat(64), encryptionKey: "b".repeat(64) });
  const services: Services = {
    db,
    logger,
    keys,
    documents,
    messenger: { email: async (message) => void emails.push(message), sms: async (message) => void texts.push(message) },
    rateLimiter: createMemoryRateLimiter(),
    background: background.run,
    health: { database: async () => {}, redis: async () => {} },
    config: { storefrontOrigin: "http://localhost:3000", adminOrigin: "http://localhost:3001", internalApiKey: INTERNAL_KEY, production: false },
  };
  const app = createApp(services);
  let nextIp = 0;

  /** Behaves like one browser: keeps cookies and sends the CSRF token. Each has its own address for rate limits. */
  class Client {
    readonly cookies = new Map<string, string>();
    readonly ip = `10.1.${Math.floor(++nextIp / 250)}.${(nextIp % 250) + 1}`;
    constructor(readonly realm: Realm) {}

    async send(method: Method, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const agent = request(app);
      const call = agent[method](path).set({
        "X-Internal-Key": INTERNAL_KEY,
        "X-Client-IP": this.ip,
        Cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        "X-CSRF-Token": this.cookies.get(`healtheasy_${this.realm}_csrf`) ?? "",
        ...headers,
      });
      const response = await (body === undefined ? call : call.send(body as object));
      for (const cookie of (response.headers["set-cookie"] as unknown as string[] | undefined) ?? []) {
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
        if (name && value) this.cookies.set(name, value);
        else if (name) this.cookies.delete(name);
      }
      await background.settle();
      return response;
    }
    get = (path: string) => this.send("get", path);
    post = (path: string, body?: unknown) => this.send("post", path, body);
    put = (path: string, body?: unknown) => this.send("put", path, body);
    patch = (path: string, body?: unknown) => this.send("patch", path, body);
    delete = (path: string, body?: unknown) => this.send("delete", path, body);

    useSession(token: string) {
      this.cookies.set(`healtheasy_${this.realm}`, token);
      this.cookies.set(`healtheasy_${this.realm}_csrf`, csrfToken(keys, token));
      return this;
    }
  }

  type StaffOptions = { role: RoleKey; modules?: ModuleKey[]; managerId?: bigint; twoFactor?: boolean };

  /** Creates an active employee who has finished logging in. */
  async function createStaff({ role, modules = [], managerId, twoFactor = role !== "staff" }: StaffOptions) {
    const email = `${role}-${randomUUID()}@staff.test`;
    const { id: roleId } = await db.role.findUniqueOrThrow({ where: { key: role } });
    const person = await db.staffUser.create({
      data: {
        email,
        name: `Test ${role}`,
        roleId,
        managerId: managerId ?? null,
        status: "ACTIVE",
        passwordHash: await hashed,
        modules: { create: modules.map((module) => ({ module })) },
      },
    });
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    if (twoFactor) {
      await db.staffTotp.create({
        data: { ownerId: person.id, secretEncrypted: keys.encrypt(secret, `totp:staff:${person.id}`), confirmedAt: new Date() },
      });
    }
    const token = randomToken();
    await db.staffSession.create({
      data: { ownerId: person.id, tokenHash: sha256(token), twoFactorAt: twoFactor ? new Date() : null, expiresAt: new Date(Date.now() + 3_600_000) },
    });
    return { ...person, secret, client: new Client("staff").useSession(token) };
  }

  /** Creates a customer with a verified email who is logged in. */
  async function createCustomer({ name = "Test Customer" } = {}) {
    const person = await db.customer.create({
      data: { email: `customer-${randomUUID()}@shop.test`, name, passwordHash: await hashed, emailVerifiedAt: new Date() },
    });
    const token = randomToken();
    await db.customerSession.create({ data: { ownerId: person.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3_600_000) } });
    return { ...person, client: new Client("customer").useSession(token) };
  }

  /** Creates a business directly, with a GST certificate so it can be approved. */
  async function createOrganisation({ assignedStaffId, gstin = "27AAPFU0939F1ZV", status = "SUBMITTED" }: {
    assignedStaffId?: bigint;
    gstin?: string;
    status?: "SUBMITTED" | "APPROVED";
  } = {}) {
    const owner = await createCustomer({ name: "Business Owner" });
    const storageKey = randomUUID();
    files.set(storageKey, Buffer.from("%PDF-1.7 test"));
    const organisation = await db.organisation.create({
      data: {
        legalName: `Test Business ${storageKey.slice(0, 8)}`,
        gstin,
        status,
        businessType: "RETAILER",
        contactName: "Business Owner",
        contactPhone: "+919876543210",
        assignedStaffId: assignedStaffId ?? null,
        members: { create: { customerId: owner.id, role: "OWNER", status: "ACTIVE" } },
        documents: { create: { kind: "GST_CERTIFICATE", fileName: "gst.pdf", mimeType: "application/pdf", sizeBytes: 13, sha256: sha256("x"), storageKey } },
      },
      include: { documents: true },
    });
    return { ...organisation, owner };
  }

  return {
    db,
    app,
    services,
    keys,
    logs,
    emails,
    texts,
    files,
    createStaff,
    createCustomer,
    createOrganisation,
    client: (realm: Realm) => new Client(realm),
    /** `offset` gives the next code when the current one was already used. */
    codeFor: (secret: string, offset = 0) => totpCode(secret, currentStep() + offset),
    lastEmailTo: (address: string) => emails.findLast(({ to }) => to === address),
    audit: (entityId: string) => db.auditLog.findMany({ where: { entityId }, orderBy: { id: "asc" } }),
    settle: background.settle,
    close: async () => {
      await background.settle();
      await db.$disconnect();
    },
  };
}

export const linkToken = (message: Email | undefined) => /token=([\w-]+)/.exec(message?.text ?? "")?.[1] ?? "";
