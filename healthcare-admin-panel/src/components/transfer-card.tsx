import Link from "next/link";
import { confirmTransfer, rejectTransfer } from "@/app/(app)/bank-transfers/actions";
import { ActionForm, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Details, Reveal, textLink } from "@/components/ui/page-parts";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatPaise, transferStatus } from "@/lib/labels";
import type { Session } from "@/lib/session";

type Transfer = components["schemas"]["BankTransfer"];

/** A bank transfer the buyer or staff reported, with the decision when it still waits. */
export function TransferCard({ transfer, session }: { transfer: Transfer; session: Session }) {
  const { status, order } = transfer;
  const amount = formatPaise(transfer.amountPaise);
  const id = <input type="hidden" name="id" value={transfer.id} />;
  return (
    <article aria-label={`Bank transfer ${transfer.reference}`} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
      <p className="flex flex-wrap items-center gap-3">
        <strong className="text-lg tabular-nums">{amount}</strong>
        <Badge tone={transferStatus[status].tone}>{transferStatus[status].label}</Badge>
        {session.permissions.includes("orders:read") ? <Link href={`/orders/${order.id}`} className={textLink}>{order.number}</Link> : order.number}
      </p>
      <Details
        items={[
          ["Bank reference (UTR)", <span key="reference" className="font-mono">{transfer.reference}</span>],
          ["Buyer", order.businessName],
          ["Reported", formatDateTime(transfer.createdAt)],
          ...(transfer.decidedBy ? [["Decided by", `${transfer.decidedBy.name}${transfer.decidedAt ? `, ${formatDateTime(transfer.decidedAt)}` : ""}`] as [string, string]] : []),
          ...(transfer.note ? [["Note", transfer.note] as [string, string]] : []),
        ]}
      />
      {status === "SUBMITTED" && session.permissions.includes("bank_transfers:update") && (
        <>
          <Reveal title="Money received">
            <p>Confirm only if <strong>{amount}</strong> with the reference <strong className="font-mono break-all">{transfer.reference}</strong> is in the bank account. The order counts as paid from then on.</p>
            <ActionForm action={confirmTransfer} submitLabel={`Confirm ${amount}`}>{id}</ActionForm>
          </Reveal>
          <Reveal title="Reject">
            <ActionForm action={rejectTransfer} submitLabel="Reject transfer" variant="danger">
              {id}
              <FormTextArea label="Reason, shown to the buyer" name="note" required maxLength={500} />
            </ActionForm>
          </Reveal>
        </>
      )}
    </article>
  );
}
