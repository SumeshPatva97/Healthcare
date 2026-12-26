import { randomBytes } from "node:crypto";
import type { Keys } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import { matchTotp, newTotpSecret, toBase32, totpUri } from "../../lib/totp.js";
import { REALMS, tables, type Realm } from "./realm.js";

const RECOVERY_CODES = 10;

const context = (realm: Realm, ownerId: bigint) => `totp:${realm}:${ownerId}`;
const recoveryHash = (keys: Keys, realm: Realm, ownerId: bigint, code: string) => keys.sign("recovery-code", `${realm}:${ownerId}:${code}`);
const normalise = (code: string) => code.toUpperCase().replaceAll(/[\s-]/g, "");

export async function hasTwoFactor(db: Transaction, realm: Realm, ownerId: bigint): Promise<boolean> {
  const row = await tables(db, realm).totp.findUnique({ where: { ownerId }, select: { confirmedAt: true } });
  return Boolean(row?.confirmedAt);
}

/** Starts setup. Nothing changes for the person until they confirm with a code from their app. */
export async function startSetup(tx: Transaction, keys: Keys, realm: Realm, ownerId: bigint, account: string) {
  if (await hasTwoFactor(tx, realm, ownerId)) throw new AppError("CONFLICT", "Two-factor login is already on.");
  const secret = newTotpSecret();
  const data = { secretEncrypted: keys.encrypt(secret, context(realm, ownerId)), lastUsedStep: 0 };
  await tables(tx, realm).totp.upsert({ where: { ownerId }, create: { ownerId, ...data }, update: data });
  return { secret, uri: totpUri(secret, account, REALMS[realm].issuer) };
}

async function acceptTotp(tx: Transaction, keys: Keys, realm: Realm, ownerId: bigint, code: string, confirmed: boolean): Promise<boolean> {
  const { totp } = tables(tx, realm);
  const row = await totp.findUnique({ where: { ownerId } });
  if (!row || Boolean(row.confirmedAt) !== confirmed) return false;
  const step = matchTotp(keys.decrypt(row.secretEncrypted, context(realm, ownerId)), code);
  if (step === null) return false;
  // The condition makes each code work once, even for two requests at the same moment.
  const used = await totp.updateMany({
    where: { ownerId, lastUsedStep: { lt: step }, secretEncrypted: row.secretEncrypted },
    data: { lastUsedStep: step, ...(!confirmed && { confirmedAt: new Date() }) },
  });
  return used.count === 1;
}

/** Turns 2FA on and returns the recovery codes. They are shown once and only their hashes are kept. */
export async function confirmSetup(tx: Transaction, keys: Keys, realm: Realm, ownerId: bigint, code: string): Promise<string[] | null> {
  if (!(await acceptTotp(tx, keys, realm, ownerId, code, false))) return null;
  const codes = Array.from({ length: RECOVERY_CODES }, () => toBase32(randomBytes(10)).slice(0, 12));
  const { recoveryCodes } = tables(tx, realm);
  await recoveryCodes.deleteMany({ where: { ownerId } });
  await recoveryCodes.createMany({ data: codes.map((value) => ({ ownerId, codeHash: recoveryHash(keys, realm, ownerId, value) })) });
  return codes.map((value) => value.match(/.{4}/g)!.join("-"));
}

/** Accepts a code from the app or a recovery code. */
export async function verifyCode(tx: Transaction, keys: Keys, realm: Realm, ownerId: bigint, input: string): Promise<"app" | "recovery" | null> {
  const code = normalise(input);
  if (/^\d{6}$/.test(code)) return (await acceptTotp(tx, keys, realm, ownerId, code, true)) ? "app" : null;
  const used = await tables(tx, realm).recoveryCodes.updateMany({
    where: { ownerId, codeHash: recoveryHash(keys, realm, ownerId, code), usedAt: null },
    data: { usedAt: new Date() },
  });
  return used.count === 1 ? "recovery" : null;
}

export async function removeTwoFactor(tx: Transaction, realm: Realm, ownerId: bigint): Promise<void> {
  const { totp, recoveryCodes } = tables(tx, realm);
  await recoveryCodes.deleteMany({ where: { ownerId } });
  await totp.deleteMany({ where: { ownerId } });
}
