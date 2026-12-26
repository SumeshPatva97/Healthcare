import Link from "next/link";
import { approveRefund, markPaid, rejectRefund, retryRefund, showDestination } from "@/app/(app)/refunds/actions";
import { ActionForm, FormField, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Details, Reveal, textLink } from "@/components/ui/page-parts";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatPaise, refundStatus } from "@/lib/labels";
import type { Session } from "@/lib/session";

type Refund = components["schemas"]["Refund"];

/** A refund with the steps this person may take. */
export function RefundCard({ refund, session }: { refund: Refund; session: Session }) {
  const { status, method, order } = refund;
  const mayDecide = session.permissions.includes("refunds:approve");
  const own = refund.requestedBy?.id === session.id;
  const id = <input type="hidden" name="id" value={refund.id} />;
  return (
    <article aria-label={`Refund of ${formatPaise(refund.amountPaise)} for order ${order.number}`} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
      <p className="flex flex-wrap items-center gap-3">
        <strong className="text-lg tabular-nums">{formatPaise(refund.amountPaise)}</strong>
        <Badge tone={refundStatus[status].tone}>{refundStatus[status].label}</Badge>
        {session.permissions.includes("orders:read") ? <Link href={`/orders/${order.id}`} className={textLink}>{order.number}</Link> : order.number}
      </p>
      <Details
        items={[
          ["Reason", refund.reason],
          ["Asked for by", `${refund.requestedBy?.name ?? "System"}, ${formatDateTime(refund.createdAt)}`],
          ["Paid back", method === "MANUAL" ? "By staff, to UPI or a bank account" : "To the original payment method"],
          ...(refund.decidedBy ? [["Decided by", refund.decidedBy.name] as [string, string]] : []),
          ...(refund.decisionNote ? [["Note", refund.decisionNote] as [string, string]] : []),
          ...(refund.reference ? [["Payment reference", refund.reference] as [string, string]] : []),
          ...(refund.completedAt ? [["Finished", formatDateTime(refund.completedAt)] as [string, string]] : []),
        ]}
      />
      {status === "APPROVED" && refund.lastError && <p className="text-danger">{refund.lastError} {refund.stuck ? "It is not tried again by itself." : "It is tried again soon."}</p>}

      {mayDecide && status === "REQUESTED" && (
        <>
          {own && session.role !== "superadmin" ? (
            <p className="text-warning">You asked for this refund yourself, so somebody else must approve it.</p>
          ) : (
            <Reveal title="Approve">
              {own && <p className="text-warning">You asked for this refund yourself. Normally somebody else approves it. If you are the only Superadmin, you can approve it with a written reason, which is recorded.</p>}
              <ActionForm action={approveRefund} submitLabel={`Approve ${formatPaise(refund.amountPaise)}`}>
                {id}
                <FormTextArea label={own ? "Why are you approving your own request?" : "Note"} name="note" required={own} maxLength={500} />
              </ActionForm>
            </Reveal>
          )}
          <Reveal title="Reject">
            <ActionForm action={rejectRefund} submitLabel="Reject refund" variant="danger">
              {id}
              <FormTextArea label="Reason" name="note" required maxLength={500} />
            </ActionForm>
          </Reveal>
        </>
      )}
      {mayDecide && status === "APPROVED" && method === "MANUAL" && (
        <>
          {refund.hasDestination ? (
            <ActionForm action={showDestination} submitLabel="Show payment details" variant="secondary" className="space-y-3">{id}</ActionForm>
          ) : (
            <p className="text-warning">The buyer has not sent UPI or bank details yet.</p>
          )}
          <Reveal title="Mark as paid">
            <p className="text-muted">Send the money first. This cannot be undone.</p>
            <ActionForm action={markPaid} submitLabel={`${formatPaise(refund.amountPaise)} is paid`}>
              {id}
              <FormField label="Payment reference from the bank or UPI app" name="reference" required minLength={6} maxLength={40} autoComplete="off" hint="Letters and digits only" />
            </ActionForm>
          </Reveal>
        </>
      )}
      {mayDecide && refund.stuck && <ActionForm action={retryRefund} submitLabel="Try again" variant="secondary">{id}</ActionForm>}
    </article>
  );
}
