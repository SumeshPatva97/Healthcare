import { addDays } from "../../lib/dates.js";
import type { Database } from "../../lib/services.js";

/** Logins and codes hold addresses and device names, so they are not kept long after they stopped working. */
export async function cleanLogins(db: Database, now = new Date()): Promise<number> {
  const before = addDays(now, -30);
  const ended = { OR: [{ expiresAt: { lt: before } }, { revokedAt: { lt: before } }] };
  const old = { expiresAt: { lt: before } };
  const counts = await Promise.all([
    db.customerSession.deleteMany({ where: ended }),
    db.staffSession.deleteMany({ where: ended }),
    db.verificationToken.deleteMany({ where: old }),
    db.staffToken.deleteMany({ where: old }),
    db.loginThrottle.deleteMany({ where: { updatedAt: { lt: before } } }),
    // Somebody typed this address, and its owner never confirmed it.
    db.newsletterSubscriber.deleteMany({ where: { status: "PENDING", updatedAt: { lt: before } } }),
  ]);
  return counts.reduce((sum, { count }) => sum + count, 0);
}
