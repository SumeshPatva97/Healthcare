import type { Tone } from "@/components/ui/badge";

export const customerStatus = {
  ACTIVE: { label: "Active", tone: "success" },
  DISABLED: { label: "Blocked", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;
