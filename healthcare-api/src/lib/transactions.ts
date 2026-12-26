import type { Database, Transaction } from "./services.js";

/** MySQL ends one side of a deadlock. The work was undone in full, so it is safe to run again. */
function isDeadlock(error: unknown): boolean {
  const { code, message = "" } = (error ?? {}) as { code?: unknown; message?: string };
  return code === "P2034" || /\b1213\b|\b1205\b|deadlock|lock wait timeout/i.test(message);
}

/**
 * For work that many people do on the same rows at once: waits longer for a connection and repeats after a deadlock.
 * Every read sees the latest saved data, so a check made after taking a lock can be trusted.
 */
export async function busyTransaction<T>(db: Database, work: (tx: Transaction) => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(work, { maxWait: 10_000, timeout: 15_000, isolationLevel: "ReadCommitted" });
    } catch (error) {
      if (attempt >= attempts || !isDeadlock(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 40 * attempt));
    }
  }
}
