import { randomDigits, randomToken, sha256, type Keys } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import { tables, type Realm } from "./realm.js";

const HOUR = 60 * 60_000;

const LIFETIME_MS = {
  invite: 72 * HOUR,
  "password-reset": HOUR,
  "verify-email": 24 * HOUR,
  "verify-phone": HOUR / 6,
} as const;

export type Purpose = keyof typeof LIFETIME_MS;
const MAX_CODE_ATTEMPTS = 5;

const cancelEarlier = (tx: Transaction, realm: Realm, ownerId: bigint, purpose: Purpose) =>
  tables(tx, realm).tokens.updateMany({ where: { ownerId, purpose, usedAt: null }, data: { usedAt: new Date() } });

/** Creates a single-use link token. Earlier links for the same purpose stop working. */
export async function issueLink(tx: Transaction, realm: Realm, ownerId: bigint, purpose: Purpose): Promise<string> {
  await cancelEarlier(tx, realm, ownerId, purpose);
  const token = randomToken();
  await tables(tx, realm).tokens.create({
    data: { ownerId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + LIFETIME_MS[purpose]) },
  });
  return token;
}

/** Uses up a link token and returns its owner. Two simultaneous uses cannot both succeed. */
export async function consumeLink(tx: Transaction, realm: Realm, purpose: Purpose, token: string): Promise<bigint> {
  const { tokens } = tables(tx, realm);
  const now = new Date();
  const row = await tokens.findFirst({ where: { tokenHash: sha256(token), purpose, usedAt: null, expiresAt: { gt: now } } });
  const claimed = row && (await tokens.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } })).count === 1;
  if (!claimed) throw new AppError("VALIDATION_FAILED", "This link has expired or was already used. Please ask for a new one.");
  return row.ownerId;
}

const codeHash = (keys: Keys, ownerId: bigint, target: string, code: string) => keys.sign("one-time-code", `${ownerId}:${target}:${code}`);

export async function issueCode(tx: Transaction, keys: Keys, ownerId: bigint, purpose: Purpose, target: string): Promise<string> {
  await cancelEarlier(tx, "customer", ownerId, purpose);
  const code = randomDigits(6);
  await tables(tx, "customer").tokens.create({
    data: {
      ownerId,
      purpose,
      target,
      tokenHash: codeHash(keys, ownerId, target, code),
      expiresAt: new Date(Date.now() + LIFETIME_MS[purpose]),
    },
  });
  return code;
}

/** Returns the verified target, or null. Attempts are counted before comparing, so parallel guesses cannot exceed the limit. */
export async function checkCode(tx: Transaction, keys: Keys, ownerId: bigint, purpose: Purpose, code: string): Promise<string | null> {
  const { tokens } = tables(tx, "customer");
  const row = await tokens.findFirst({ where: { ownerId, purpose, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: "desc" } });
  if (!row?.target) return null;
  const counted = await tokens.updateMany({
    where: { id: row.id, usedAt: null, attempts: { lt: MAX_CODE_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count !== 1 || row.tokenHash !== codeHash(keys, ownerId, row.target, code)) return null;
  const used = await tokens.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1 ? row.target : null;
}
