import { Badge } from "@/components/ui/badge";

type Payment = { paid: boolean; refundedPaise?: number; totalPaise?: number };

export function PaymentBadge({ paid, refundedPaise = 0, totalPaise = 0 }: Payment) {
  if (!paid) return <Badge tone="warning">Not paid</Badge>;
  if (refundedPaise > 0) return <Badge>{refundedPaise >= totalPaise ? "Refunded" : "Partly refunded"}</Badge>;
  return <Badge tone="success">Paid</Badge>;
}
