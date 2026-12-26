import type { Tone } from "@/components/ui/badge";

export const returnStatus = {
  REQUESTED: { label: "Waiting for a decision", tone: "warning" },
  APPROVED: { label: "Approved, not finished", tone: "herbal" },
  REJECTED: { label: "Rejected", tone: "danger" },
  COMPLETED: { label: "Completed", tone: "success" },
} as const satisfies Record<string, { label: string; tone: Tone }>;
export const RETURN_STATUSES = Object.keys(returnStatus) as (keyof typeof returnStatus)[];

export const returnReason = { DAMAGED: "Damaged", WRONG_ITEM: "Wrong product", DEFECTIVE: "Does not work or poor quality", EXPIRED: "Expired" } as const;
