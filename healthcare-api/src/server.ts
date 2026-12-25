import { join } from "node:path";
import { loadEnv } from "./config/env.js";
import { createApp } from "./http/app.js";
import { createLocalCourier } from "./lib/courier.js";
import { createKeys } from "./lib/crypto.js";
import { createDatabase, createRedis } from "./lib/dependencies.js";
import { createLocalDocumentStore } from "./lib/document-store.js";
import { createLocalMediaStore } from "./lib/media-store.js";
import { createLogger } from "./lib/logger.js";
import { createLocalMessenger } from "./lib/messenger.js";
import { createRedisRateLimiter } from "./lib/rate-limit.js";
import { createBackground } from "./lib/services.js";

const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const db = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, logger);
const background = createBackground(logger);

const app = createApp({
  db,
  logger,
  keys: createKeys({ signingKey: env.SIGNING_KEY, encryptionKey: env.DATA_ENCRYPTION_KEY }),
  messenger: createLocalMessenger(join(env.LOCAL_DATA_DIR, "messages")),
  documents: createLocalDocumentStore(join(env.LOCAL_DATA_DIR, "documents")),
  media: createLocalMediaStore(join(env.LOCAL_DATA_DIR, "media"), env.LOCAL_MEDIA_URL),
  courier: createLocalCourier(),
  rateLimiter: createRedisRateLimiter(redis),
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
});

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, "The API could not start");
    process.exit(1);
  }
  logger.info({ port: env.PORT }, "The API is running");
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "Stopping");
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await background.settle();
    redis.disconnect();
    await db.$disconnect();
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
