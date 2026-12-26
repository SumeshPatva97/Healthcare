import type { Transaction } from "../../lib/services.js";

export type CustomerPrincipal = {
  id: bigint;
  publicId: string;
  email: string;
  name: string;
  hasTwoFactor: boolean;
  stage: "complete" | "two_factor";
  session: { id: bigint; twoFactorAt: Date | null };
  /** The approved business this person buys for, or null. Wholesale prices depend on this alone. */
  business: { id: bigint; publicId: string; legalName: string } | null;
};

/** Read again on every request, so suspending a business removes wholesale access at once. */
export async function loadCustomer(db: Transaction, session: { id: bigint; ownerId: bigint; twoFactorAt: Date | null }): Promise<CustomerPrincipal | null> {
  const row = await db.customer.findUnique({
    where: { id: session.ownerId },
    include: {
      totp: { select: { confirmedAt: true } },
      memberships: { where: { status: "ACTIVE", organisation: { status: "APPROVED" } }, include: { organisation: true }, take: 1 },
    },
  });
  if (!row || row.status !== "ACTIVE" || !row.emailVerifiedAt) return null;
  const hasTwoFactor = Boolean(row.totp?.confirmedAt);
  const organisation = row.memberships[0]?.organisation;
  return {
    id: row.id,
    publicId: row.publicId,
    email: row.email,
    name: row.name,
    hasTwoFactor,
    stage: hasTwoFactor && !session.twoFactorAt ? "two_factor" : "complete",
    session: { id: session.id, twoFactorAt: session.twoFactorAt },
    business: organisation ? { id: organisation.id, publicId: organisation.publicId, legalName: organisation.legalName } : null,
  };
}
