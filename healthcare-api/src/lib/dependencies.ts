import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { Redis } from "ioredis";
import type { Logger } from "pino";
import { PrismaClient } from "../generated/prisma/client.js";

export type HealthCheck = () => Promise<void>;

export function createDatabase(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const isLocal = ["127.0.0.1", "localhost"].includes(url.hostname);
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 10,
    connectTimeout: 2_000,
    // MySQL 8.4 needs its public key for local logins without TLS. Remote connections use TLS.
    ...(isLocal ? { allowPublicKeyRetrieval: true } : { ssl: true }),
  });
  return new PrismaClient({ adapter });
}

export function createRedis(redisUrl: string, logger: Logger) {
  const redis = new Redis(redisUrl, {
    connectTimeout: 2_000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  redis.on("error", (error: Error) => logger.warn({ reason: error.message }, "Redis is unavailable"));
  return redis;
}
