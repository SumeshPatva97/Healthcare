import { sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";

const MINUTE = 60_000;
const FORGET_AFTER_MS = 60 * MINUTE;

/** The first four mistakes are free. After that each one waits longer. */
export function blockFor(failures: number): number {
  if (failures < 5) return 0;
  if (failures === 5) return MINUTE;
  if (failures === 6) return 5 * MINUTE;
  return 15 * MINUTE;
}

export async function assertNotBlocked(db: Transaction, key: string): Promise<void> {
  const row = await db.loginThrottle.findUnique({ where: { keyHash: sha256(key) } });
  if (row?.blockedUntil && row.blockedUntil > new Date()) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
  }
}

/** Call this first in the transaction of an attempt. The row lock makes attempts sent at the same moment wait for each other. */
export async function startAttempt(tx: Transaction, key: string): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO login_throttles (key_hash, failures, updated_at) VALUES (${sha256(key)}, 0, ${new Date()})
    ON DUPLICATE KEY UPDATE failures = failures`;
  await assertNotBlocked(tx, key);
}

/** Returns the number of recent failures. */
export async function recordFailure(tx: Transaction, key: string): Promise<number> {
  const keyHash = sha256(key);
  const now = new Date();
  const forgetBefore = new Date(now.getTime() - FORGET_AFTER_MS);
  await tx.$executeRaw`
    INSERT INTO login_throttles (key_hash, failures, updated_at) VALUES (${keyHash}, 1, ${now})
    ON DUPLICATE KEY UPDATE failures = IF(updated_at < ${forgetBefore}, 1, failures + 1), updated_at = ${now}`;
  const { failures } = await tx.loginThrottle.findUniqueOrThrow({ where: { keyHash } });
  const wait = blockFor(failures);
  await tx.loginThrottle.update({
    where: { keyHash },
    data: { blockedUntil: wait ? new Date(now.getTime() + wait) : null, updatedAt: now },
  });
  return failures;
}

export const clearFailures = (tx: Transaction, key: string) => tx.loginThrottle.deleteMany({ where: { keyHash: sha256(key) } });
