import type { ConsentPurpose } from "../../generated/prisma/client.js";
import type { Transaction } from "../../lib/services.js";

/** The published page that holds the text for each kind of consent. */
const POLICY_PAGES: Record<ConsentPurpose, string> = {
  TERMS: "terms",
  PRIVACY_POLICY: "privacy-policy",
  MARKETING_EMAIL: "privacy-policy",
  MARKETING_SMS: "privacy-policy",
};

export const CONSENT_PURPOSES = Object.keys(POLICY_PAGES) as ConsentPurpose[];

export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;

/** Names the exact text on the website now, such as "terms-4", so each record shows what the person agreed to. */
export async function policyVersion(tx: Transaction, purpose: ConsentPurpose): Promise<string> {
  const slug = POLICY_PAGES[purpose];
  const page = await tx.page.findUnique({ where: { slug }, include: { publishedVersion: { select: { number: true } } } });
  return page?.publishedVersion ? `${slug}-${page.publishedVersion.number}` : "draft-1";
}

export async function recordConsents(tx: Transaction, customerId: bigint, source: string, choices: ConsentChoices): Promise<void> {
  for (const [key, granted] of Object.entries(choices)) {
    const purpose = key as ConsentPurpose;
    await tx.consent.create({ data: { customerId, purpose, granted, version: await policyVersion(tx, purpose), source } });
  }
}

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
