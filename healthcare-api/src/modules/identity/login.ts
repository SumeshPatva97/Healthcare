import { hashPassword, verifyPassword } from "../../lib/password.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { writeAudit, type Actor, type RequestMeta } from "../audit/audit.js";
import { REALMS, tables, type Realm } from "./realm.js";
import { createSession, revokeAllSessions, revokeSession } from "./sessions.js";
import { assertNotBlocked, clearFailures, recordFailure, startAttempt } from "./throttle.js";
import { consumeLink, type Purpose } from "./tokens.js";
import { confirmSetup, removeTwoFactor, verifyCode } from "./two-factor.js";

// Steps that work the same way for staff and customers.

export type Person = { id: bigint; publicId: string };

const actorOf = (realm: Realm, person: Person): Actor => ({ type: REALMS[realm].actor, id: person.publicId });
const passwordKey = (realm: Realm, email: string) => `${realm}:password:${email}`;
const codeKey = (realm: Realm, ownerId: bigint) => `${realm}:two-factor:${ownerId}`;

/** Checks a password and slows down repeated mistakes. A failure is saved even though the request then fails. */
export async function checkPassword<T extends Person & { passwordHash: string | null }>(
  { db }: Services,
  realm: Realm,
  meta: RequestMeta,
  { email, password, person }: { email: string; password: string; person: T | null },
): Promise<T> {
  const key = passwordKey(realm, email);
  await assertNotBlocked(db, key);
  const correct = await verifyPassword(person?.passwordHash, password);
  const accepted = await busyTransaction(db, async (tx) => {
    await startAttempt(tx, key);
    if (correct && person) {
      await clearFailures(tx, key);
      return person;
    }
    const failures = await recordFailure(tx, key);
    await writeAudit(tx, meta, {
      actor: { type: "ANONYMOUS" },
      action: `${realm}.login_failed`,
      entity: { type: realm, id: person?.publicId ?? null },
      changes: { email, failures },
    });
    return null;
  });
  if (!accepted) throw new AppError("UNAUTHENTICATED", "The email or password is not correct.");
  return accepted;
}

export async function checkTwoFactorCode({ db, keys }: Services, realm: Realm, meta: RequestMeta, person: Person, code: string): Promise<void> {
  const key = codeKey(realm, person.id);
  const accepted = await busyTransaction(db, async (tx) => {
    await startAttempt(tx, key);
    const method = await verifyCode(tx, keys, realm, person.id, code);
    if (method) {
      await clearFailures(tx, key);
      if (method === "recovery") {
        await writeAudit(tx, meta, { actor: actorOf(realm, person), action: `${realm}.recovery_code_used`, entity: { type: realm, id: person.publicId } });
      }
      return true;
    }
    const failures = await recordFailure(tx, key);
    await writeAudit(tx, meta, {
      actor: actorOf(realm, person),
      action: `${realm}.two_factor_failed`,
      entity: { type: realm, id: person.publicId },
      changes: { failures },
    });
    return false;
  });
  if (!accepted) throw new AppError("VALIDATION_FAILED", "Some details need correcting.", [{ path: "code", message: "That code is not correct, or was already used." }]);
}

/** Replaces the session, so a token seen before login finished is worthless afterwards. */
export async function upgradeSession({ db }: Services, realm: Realm, meta: RequestMeta, person: Person, oldSessionId: bigint): Promise<string> {
  return db.$transaction(async (tx) => {
    const revoked = await revokeSession(tx, realm, oldSessionId);
    if (revoked.count !== 1) throw new AppError("UNAUTHENTICATED", "Please log in.");
    return createSession(tx, realm, { ownerId: person.id, twoFactorAt: new Date(), meta });
  });
}

/** Turns 2FA on, ends every other session and returns a new one with the recovery codes. */
export async function finishTwoFactorSetup({ db, keys }: Services, realm: Realm, meta: RequestMeta, person: Person, code: string) {
  const key = codeKey(realm, person.id);
  const result = await busyTransaction(db, async (tx) => {
    await startAttempt(tx, key);
    const recoveryCodes = await confirmSetup(tx, keys, realm, person.id, code);
    if (!recoveryCodes) {
      await recordFailure(tx, key);
      return null;
    }
    await clearFailures(tx, key);
    await revokeAllSessions(tx, realm, person.id);
    const token = await createSession(tx, realm, { ownerId: person.id, twoFactorAt: new Date(), meta });
    await writeAudit(tx, meta, { actor: actorOf(realm, person), action: `${realm}.two_factor_enabled`, entity: { type: realm, id: person.publicId } });
    return { recoveryCodes, token };
  });
  if (!result) throw new AppError("VALIDATION_FAILED", "Some details need correcting.", [{ path: "code", message: "That code is not correct. Check the time on your phone and try the next code." }]);
  return result;
}

export async function turnOffTwoFactor(tx: Transaction, realm: Realm, person: Person, meta: RequestMeta, actor: Actor): Promise<void> {
  await removeTwoFactor(tx, realm, person.id);
  await writeAudit(tx, meta, { actor, action: `${realm}.two_factor_removed`, entity: { type: realm, id: person.publicId } });
}

/** Sets a password from an emailed link and ends every session. */
export async function setPasswordFromLink(
  { db }: Services,
  realm: Realm,
  meta: RequestMeta,
  { token, password, purpose }: { token: string; password: string; purpose: Purpose },
  save: (tx: Transaction, ownerId: bigint, passwordHash: string) => Promise<Person & { email: string }>,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const ownerId = await consumeLink(tx, realm, purpose, token);
    const person = await save(tx, ownerId, passwordHash);
    await revokeAllSessions(tx, realm, ownerId);
    await clearFailures(tx, passwordKey(realm, person.email));
    await writeAudit(tx, meta, {
      actor: actorOf(realm, person),
      action: purpose === "invite" ? `${realm}.invite_accepted` : `${realm}.password_reset`,
      entity: { type: realm, id: person.publicId },
    });
  });
}

export async function listSessions(db: Transaction, realm: Realm, ownerId: bigint, currentId: bigint) {
  const now = Date.now();
  const rows = await tables(db, realm).sessions.findMany({
    where: { ownerId, revokedAt: null, expiresAt: { gt: new Date(now) }, lastSeenAt: { gt: new Date(now - REALMS[realm].idleMs) } },
    orderBy: { lastSeenAt: "desc" },
    take: 50,
  });
  return rows.map((row) => ({
    id: row.publicId,
    device: row.userAgent,
    ip: row.ip,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    current: row.id === currentId,
  }));
}
