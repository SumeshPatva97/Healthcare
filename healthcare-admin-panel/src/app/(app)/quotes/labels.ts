import type { Tone } from "@/components/ui/badge";

export const quoteStatus = {
  REQUESTED: { label: "Waiting for our price", tone: "warning" },
  SENT: { label: "Sent to the buyer", tone: "herbal" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  DECLINED: { label: "Declined", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: Tone }>;
export const QUOTE_STATUSES = Object.keys(quoteStatus) as (keyof typeof quoteStatus)[];
