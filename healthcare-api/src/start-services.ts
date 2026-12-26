import { join } from "node:path";
import type { Env } from "./config/env.js";
import { createAnswerMemory } from "./lib/answer-memory.js";
import { createLocalCourier } from "./lib/courier.js";
import { createKeys } from "./lib/crypto.js";
import { createDatabase, createRedis } from "./lib/dependencies.js";
import { createLocalDocumentStore } from "./lib/document-store.js";
import { createLogger } from "./lib/logger.js";
import { createLocalMediaStore } from "./lib/media-store.js";
import { createLocalMessenger } from "./lib/messenger.js";
import { createFileStore, createLocalPayments } from "./lib/payments.js";
import { createRedisRateLimiter } from "./lib/rate-limit.js";
import { createBackground, type Services } from "./lib/services.js";
import { createRedisStore } from "./lib/temporary-store.js";

/** Connects everything the API and the worker use. The provider adapters are chosen here and nowhere else. */
export function startServices(env: Env) {
  const logger = createLogger(env.LOG_LEVEL);
  const db = createDatabase(env.DATABASE_URL);
  const redis = createRedis(env.REDIS_URL, logger);
  const background = createBackground(logger);
  const keys = createKeys({ signingKey: env.SIGNING_KEY, encryptionKey: env.DATA_ENCRYPTION_KEY });
  const folder = (name: string) => join(env.LOCAL_DATA_DIR, name);
  const services: Services = {
    db,
    logger,
    keys,
    messenger: createLocalMessenger(folder("messages")),
    documents: createLocalDocumentStore(folder("documents")),
    media: createLocalMediaStore(folder("media"), env.LOCAL_MEDIA_URL),
    courier: createLocalCourier(keys),
    payments: createLocalPayments(keys, createFileStore(folder("payments"))),
    rateLimiter: createRedisRateLimiter(redis),
    drafts: createRedisStore(redis),
    memory: createAnswerMemory({ seconds: 10, most: 500 }),
    background: background.run,
    health: {
      database: async () => void (await db.$queryRaw`SELECT 1`),
      redis: async () => void (await redis.ping()),
    },
    config: {
      storefrontOrigin: env.STOREFRONT_ORIGIN,
      adminOrigin: env.ADMIN_ORIGIN,
      internalApiKey: env.INTERNAL_API_KEY,
      production: env.NODE_ENV === "production",
    },
  };
  return {
    services,
    async stop() {
      await background.settle();
      redis.disconnect();
      await db.$disconnect();
    },
  };
}
