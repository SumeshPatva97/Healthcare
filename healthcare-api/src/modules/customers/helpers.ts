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
