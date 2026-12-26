import type { Logger } from "pino";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { AnswerMemory } from "./answer-memory.js";
import type { Courier } from "./courier.js";
import type { Keys } from "./crypto.js";
import type { HealthCheck } from "./dependencies.js";
import type { DocumentStore } from "./document-store.js";
import type { MediaStore } from "./media-store.js";
import type { Messenger } from "./messenger.js";
import type { PaymentProvider } from "./payments.js";
import type { RateLimiter } from "./rate-limit.js";
import type { TemporaryStore } from "./temporary-store.js";

export type Database = PrismaClient;
export type Transaction = Prisma.TransactionClient;

export type Services = {
  db: Database;
  logger: Logger;
  keys: Keys;
  messenger: Messenger;
  documents: DocumentStore;
  media: MediaStore;
  courier: Courier;
  payments: PaymentProvider;
  rateLimiter: RateLimiter;
  /** Unsaved page drafts, for the live preview. */
  drafts: TemporaryStore;
  /** Left out in tests, where every change must show at once. */
  memory?: AnswerMemory;
  health: { database: HealthCheck; redis: HealthCheck };
  config: {
    storefrontOrigin: string;
    adminOrigin: string;
    internalApiKey: string;
    production: boolean;
  };
  /** Runs work after the response, so its duration reveals nothing. Failures are logged. */
  background(task: () => Promise<void>): void;
};

export function createBackground(logger: Logger) {
  const running = new Set<Promise<void>>();
  return {
    run(task: () => Promise<void>) {
      const work = task()
        .catch((error: unknown) => logger.error({ err: error }, "Background work failed"))
        .finally(() => running.delete(work));
      running.add(work);
    },
    /** Waits for everything in progress, for shutdown and tests. */
    async settle() {
      while (running.size) await Promise.all(running);
    },
  };
}
