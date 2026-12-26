import type { Transaction } from "../../lib/services.js";

/** Staff and customers log in separately, with their own tables, cookies and session lengths (A-004). */
export type Realm = "staff" | "customer";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const REALMS = {
  staff: { actor: "STAFF", idleMs: 30 * MINUTE, maxMs: DAY / 2, issuer: "Healtheasy Admin" },
  customer: { actor: "CUSTOMER", idleMs: 14 * DAY, maxMs: 30 * DAY, issuer: "Healtheasy" },
} as const;

/**
 * The login tables of one realm. Both sets have identical columns in schema.prisma,
 * so the customer tables can be used through the staff types.
 */
export function tables(tx: Transaction, realm: Realm) {
  const staff = {
    sessions: tx.staffSession,
    totp: tx.staffTotp,
    recoveryCodes: tx.staffRecoveryCode,
    tokens: tx.staffToken,
  };
  if (realm === "staff") return staff;
  return {
    sessions: tx.customerSession,
    totp: tx.customerTotp,
    recoveryCodes: tx.customerRecoveryCode,
    tokens: tx.verificationToken,
  } as unknown as typeof staff;
}
