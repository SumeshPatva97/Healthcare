import type { Tone } from "@/components/ui/badge";
import type { components } from "@/lib/api/schema";

export type StoreQuote = components["schemas"]["StoreQuote"];

export const QUOTE_STATUS: Record<StoreQuote["status"], { label: string; tone: Tone; meaning: string }> = {
  REQUESTED: { label: "We are working on it", tone: "neutral", meaning: "We are checking your request. We will email you when the prices are ready." },
  SENT: { label: "Ready to accept", tone: "warning", meaning: "Your prices are ready. Accept the quote to place the order." },
  ACCEPTED: { label: "Accepted", tone: "success", meaning: "You accepted this quote, and the order is placed." },
  DECLINED: { label: "Declined", tone: "danger", meaning: "This quote is closed. You can ask for a new one from your cart." },
  EXPIRED: { label: "Expired", tone: "danger", meaning: "The last day to accept has passed. You can ask for a new quote from your cart." },
};
