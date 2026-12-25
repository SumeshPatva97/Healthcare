import type { ConsentPurpose } from "../../generated/prisma/client.js";
import type { Transaction } from "../../lib/services.js";

/** Change these when the published text changes, so each record shows what the person agreed to. */
export const CONSENT_VERSIONS: Record<ConsentPurpose, string> = {
  TERMS: "draft-1",
  PRIVACY_POLICY: "draft-1",
  MARKETING_EMAIL: "draft-1",
  MARKETING_SMS: "draft-1",
};

export const CONSENT_PURPOSES = Object.keys(CONSENT_VERSIONS) as ConsentPurpose[];

export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;

export const recordConsents = (tx: Transaction, customerId: bigint, source: string, choices: ConsentChoices) =>
  tx.consent.createMany({
    data: Object.entries(choices).map(([key, granted]) => {
      const purpose = key as ConsentPurpose;
      return { customerId, purpose, granted, version: CONSENT_VERSIONS[purpose], source };
    }),
  });

/** The latest row for each purpose is the current choice. */
export async function currentConsents(db: Transaction, customerId: bigint) {
  const latest = await Promise.all(
    CONSENT_PURPOSES.map((purpose) => db.consent.findFirst({ where: { customerId, purpose }, orderBy: { id: "desc" } })),
  );
  return CONSENT_PURPOSES.map((purpose, index) => ({
    purpose,
    granted: latest[index]?.granted ?? false,
    version: latest[index]?.version ?? null,
    changedAt: latest[index]?.createdAt.toISOString() ?? null,
  }));
}
