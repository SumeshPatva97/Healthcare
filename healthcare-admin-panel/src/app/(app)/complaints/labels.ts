import type { Tone } from "@/components/ui/badge";
import type { components } from "@/lib/api/schema";
import { formatDateTime } from "@/lib/labels";

type Complaint = components["schemas"]["ComplaintRow"];

export const complaintStatus: Record<Complaint["status"], { label: string; tone: Tone }> = {
  OPEN: { label: "Waiting for an answer", tone: "warning" },
  ACKNOWLEDGED: { label: "Answered", tone: "neutral" },
  RESOLVED: { label: "Settled", tone: "success" },
};

/** The next deadline in words, so that being late is not shown by colour alone. */
export function deadline({ status, overdue, acknowledgedAt, acknowledgeBy, resolveBy, resolvedAt }: Pick<Complaint, "status" | "overdue" | "acknowledgedAt" | "acknowledgeBy" | "resolveBy" | "resolvedAt">): string {
  if (status === "RESOLVED") return resolvedAt ? `Settled ${formatDateTime(resolvedAt)}` : "Settled";
  if (overdue === "SETTLE") return `Overdue: had to be settled by ${formatDateTime(resolveBy)}`;
  if (overdue === "ANSWER") return `Overdue: had to be answered by ${formatDateTime(acknowledgeBy)}`;
  return acknowledgedAt ? `Settle by ${formatDateTime(resolveBy)}` : `Answer by ${formatDateTime(acknowledgeBy)}`;
}
