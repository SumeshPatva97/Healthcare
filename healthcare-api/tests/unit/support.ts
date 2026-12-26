import { createKeys } from "../../src/lib/crypto.js";
import type { Services } from "../../src/lib/services.js";
import { createLogger } from "../../src/lib/logger.js";
import { createMemoryRateLimiter } from "../../src/lib/rate-limit.js";

/** Services for tests that must not touch a database. Any database use throws. */
export function offlineServices(overrides: Partial<Services> = {}): Services {
  const fail = async () => {
    throw new Error("Not available in unit tests");
  };
  return {
    db: undefined as unknown as Services["db"],
    logger: createLogger("silent"),
    keys: createKeys({ signingKey: "a".repeat(64), encryptionKey: "b".repeat(64) }),
    messenger: { email: fail, sms: fail },
    documents: { put: fail, get: fail, delete: fail },
    media: { put: fail, get: fail },
    drafts: { put: fail, get: fail },
    courier: { name: "none", estimate: fail, book: fail, cancel: fail, readMessage: () => null },
    payments: { name: "none", createOrder: fail, findPayment: fail, refund: fail, readMessage: () => null },
    rateLimiter: createMemoryRateLimiter(),
    background: () => {},
    health: { database: async () => {}, redis: async () => {} },
    config: { storefrontOrigin: "http://localhost:3000", adminOrigin: "http://localhost:3001", internalApiKey: "c".repeat(64), production: false },
    ...overrides,
  };
}
