import { loadEnv } from "./config/env.js";
import { createApp } from "./http/app.js";
import { createDatabase, createRedis } from "./lib/dependencies.js";
import { createLogger } from "./lib/logger.js";

const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const database = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, logger);

const app = createApp({
  logger,
  allowedOrigins: [env.STOREFRONT_ORIGIN, env.ADMIN_ORIGIN],
  health: {
    database: async () => void (await database.$queryRaw`SELECT 1`),
    redis: async () => void (await redis.ping()),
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
    redis.disconnect();
    await database.$disconnect();
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
