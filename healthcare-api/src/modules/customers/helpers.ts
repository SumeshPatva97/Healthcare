import { randomToken, sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import type { Actor, RequestMeta } from "../audit/audit.js";
import { checkPassword } from "../identity/login.js";
import { issueLink } from "../identity/tokens.js";
import type { CustomerPrincipal } from "./principal.js";

export const customerActor = ({ publicId }: { publicId: string }): Actor => ({ type: "CUSTOMER", id: publicId });

/** Makes changes that depend on a count or on another record happen one at a time for each customer. Call it first. */
export const lockCustomer = (tx: Transaction, id: bigint) => tx.$queryRaw`SELECT id FROM customers WHERE id = ${id} FOR UPDATE`;

export const isDuplicate = (error: unknown) => (error as { code?: unknown } | null)?.code === "P2002";

export const fieldError = (path: string, message: string) => new AppError("VALIDATION_FAILED", "Some details need correcting.", [{ path, message }]);

/** Asks a logged-in customer for their password again before a sensitive change. */
export async function confirmPassword(services: Services, meta: RequestMeta, customer: CustomerPrincipal, password: string, path: string): Promise<void> {
  const person = await services.db.customer.findUniqueOrThrow({ where: { id: customer.id } });
  try {
    await checkPassword(services, "customer", meta, { email: person.email, password, person });
  } catch (error) {
    // The person is logged in, so a wrong password is a form mistake and must not look like an ended session.
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") throw fieldError(path, "That password is not correct.");
    throw error;
  }
}

/** Sends a new confirmation link after the response. Repeated requests are limited for each account. */
export function sendVerificationLink({ background, rateLimiter, db, messenger, config }: Services, customer: { id: bigint; email: string }): void {
  background(async () => {
    if (!(await rateLimiter.allow(`verify-email:${customer.id}`, 5, 3600))) return;
    const token = await db.$transaction((tx) => issueLink(tx, "customer", customer.id, "verify-email"));
    await messenger.email({
      to: customer.email,
      subject: "Confirm your email for Healtheasy",
      text: `Open this link within 24 hours to confirm your email. You will need the password you chose:\n${config.storefrontOrigin}/verify-email?token=${token}\n\nIf you did not create this account, ignore this email.`,
    });
  });
}

const CHANGE_EMAIL = "change-email";
const CHANGE_EMAIL_MS = 24 * 60 * 60_000;

/** Creates a single-use link token for a new address. Earlier links of this customer stop working. */
export async function issueEmailChange(tx: Transaction, ownerId: bigint, target: string): Promise<string> {
  await lockCustomer(tx, ownerId);
  await tx.verificationToken.updateMany({ where: { ownerId, purpose: CHANGE_EMAIL, usedAt: null }, data: { usedAt: new Date() } });
  const token = randomToken();
  await tx.verificationToken.create({
    data: { ownerId, purpose: CHANGE_EMAIL, target, tokenHash: sha256(token), expiresAt: new Date(Date.now() + CHANGE_EMAIL_MS) },
  });
  return token;
}

/** The open request behind a link, or null. */
export async function findEmailChange(db: Transaction, token: string) {
  const row = await db.verificationToken.findFirst({
    where: { tokenHash: sha256(token), purpose: CHANGE_EMAIL, usedAt: null, expiresAt: { gt: new Date() }, owner: { status: "ACTIVE" } },
    include: { owner: true },
  });
  return row?.target ? { id: row.id, owner: row.owner, target: row.target } : null;
}

/** Uses up the link, and any other emailed link, because those went to the old address. Returns false when it was already used. */
export async function closeEmailChange(tx: Transaction, { id, owner }: { id: bigint; owner: { id: bigint } }): Promise<boolean> {
  const usedAt = new Date();
  const claimed = await tx.verificationToken.updateMany({ where: { id, usedAt: null }, data: { usedAt } });
  await tx.verificationToken.updateMany({ where: { ownerId: owner.id, purpose: { in: ["password-reset", "verify-email"] }, usedAt: null }, data: { usedAt } });
  return claimed.count === 1;
}
