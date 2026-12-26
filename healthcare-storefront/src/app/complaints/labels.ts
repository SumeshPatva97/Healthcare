import type { Tone } from "@/components/ui/badge";
import type { components } from "@/lib/api/schema";

export type Complaint = components["schemas"]["Complaint"];

export const COMPLAINT_CATEGORIES: Record<Complaint["category"], string> = {
  ORDER: "An order",
  DELIVERY: "Delivery",
  PAYMENT: "Payment or refund",
  PRODUCT: "A product",
  PRIVACY: "My personal data",
  OTHER: "Something else",
};

export const COMPLAINT_STATUS: Record<Complaint["status"], { label: string; tone: Tone }> = {
  OPEN: { label: "Waiting for our answer", tone: "warning" },
  ACKNOWLEDGED: { label: "Answered", tone: "neutral" },
  RESOLVED: { label: "Settled", tone: "success" },
};
