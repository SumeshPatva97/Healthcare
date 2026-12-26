import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import type { components } from "@/lib/api/schema";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime, formatPaise, paymentMethod, refundStatus } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { approveReturn, completeReturn, rejectReturn } from "../actions";
import { rowName } from "../inspection";
import { returnReason, returnStatus } from "../labels";

export const metadata: Metadata = { title: "Return" };

type Item = components["schemas"]["Return"]["items"][number];

/** One product with every batch that was sent, because the batch on the pack decides where the units go. */
function InspectionFields({ item }: { item: Item }) {
  const batches = item.batches.filter(({ sent, returned }) => sent > returned);
  return (
    <fieldset className="space-y-4">
      <legend className="font-semibold">{item.name}: {item.quantity} coming back</legend>
      {batches.map(({ batchNumber, expiresOn, sent, returned }) => {
        const row = rowName(item.itemId, batchNumber);
        const max = Math.min(item.quantity, sent - returned);
        return (
          <div key={batchNumber} className="space-y-3">
            <p>Batch <span className="font-mono">{batchNumber}</span>, expires {formatDate(expiresOn)}, {sent} sent</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Can be sold again" name={`sellable.${row}`} type="number" min={0} max={max} required defaultValue={0} />
              <FormField label="Thrown away" name={`discarded.${row}`} type="number" min={0} max={max} required defaultValue={0} />
              <FormField label="Note" name={`note.${row}`} maxLength={500} />
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

export default async function ReturnPage({ params }: PageProps<"/returns/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const row = await load(api.GET("/v1/admin/returns/{id}", { params: { path: { id } } }));
  if (!row) return <NoAccess />;

  const may = (permission: string) => session.permissions.includes(permission);
  const { status, order, items } = row;
  const hiddenId = <input type="hidden" name="id" value={row.id} />;
  const itemName = (itemId: string) => items.find((item) => item.itemId === itemId)?.name ?? "";

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={returnStatus[status].tone}>{returnStatus[status].label}</Badge>}>Return for {order.number}</PageTitle>

      <Panel title="Request">
        <Details
          items={[
            ["Order", may("orders:read") ? <Link key="order" href={`/orders/${order.id}`} className={textLink}>{order.number}</Link> : order.number],
            ["Buyer", order.buyer],
            ["Email", row.email],
            ["Phone", row.phone],
            ["What is wrong", returnReason[row.reason]],
            ["Asked", formatDateTime(row.createdAt)],
            ["Delivered", row.deliveredAt && formatDateTime(row.deliveredAt)],
            ["Paid by", paymentMethod[row.paymentMethod]],
          ]}
        />
        <div><h3 className="text-sm text-muted">In the buyer&rsquo;s words</h3><p className="break-words whitespace-pre-line">{row.details}</p></div>
        <DataTable
          caption="Products to return"
          rows={items}
          rowKey={(item) => item.itemId}
          empty="No products."
          columns={[
            { header: "Product", cell: (item) => <>{item.name}<span className="block text-sm text-muted">{item.sku}</span></> },
            { header: "Ordered", align: "right", cell: (item) => item.orderedQuantity },
            { header: "Returning", align: "right", cell: (item) => item.quantity },
            { header: "Batches sent", cell: (item) => item.batches.map(({ batchNumber, sent }) => <span key={batchNumber} className="block"><span className="font-mono">{batchNumber}</span>: {sent}</span>) },
          ]}
        />
      </Panel>

      <Panel title="Photos">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {/* Plain links: the address downloads a file and is not a page. */}
          {row.photos.map((photo, index) => <li key={photo.id}><a href={`/returns/${row.id}/photos/${photo.id}`} className={textLink}>Photo {index + 1}</a></li>)}
        </ul>
        <p className="text-sm text-muted">Every download is recorded.</p>
      </Panel>

      {(row.decidedAt || row.completedAt) && (
        <Panel title="Decision">
          <Details
            items={[
              ["Decided by", row.decidedBy],
              ["Decided", row.decidedAt && formatDateTime(row.decidedAt)],
              ...(row.needsPickup === null ? [] : [["Goods", row.needsPickup ? "Have to come back" : "Do not have to come back"] as [string, string]]),
              ...(row.decisionNote ? [["Message to the buyer", row.decisionNote] as [string, string]] : []),
              ...(row.completedAt ? [["Completed", formatDateTime(row.completedAt)] as [string, string]] : []),
            ]}
          />
        </Panel>
      )}

      {status === "REQUESTED" && may("returns:approve") && (
        <Panel title="Decide">
          <Reveal title="Approve">
            <ActionForm action={approveReturn} submitLabel="Approve return">
              {hiddenId}
              <FormSelect
                label="Do the goods have to come back?"
                name="needsPickup"
                required
                defaultValue="yes"
                options={[{ value: "yes", label: "Yes, we pick them up and inspect them" }, { value: "no", label: "No, refund without the goods" }]}
              />
              <FormTextArea label="Message to the buyer" name="note" maxLength={1000} hint="For example, when the courier comes." />
            </ActionForm>
          </Reveal>
          <Reveal title="Reject">
            <ActionForm action={rejectReturn} submitLabel="Reject return" variant="danger">
              {hiddenId}
              <FormTextArea label="Reason, shown to the buyer" name="note" required maxLength={1000} />
            </ActionForm>
          </Reveal>
        </Panel>
      )}

      {status === "APPROVED" && may("returns:update") && (
        <Panel title={row.needsPickup ? "Inspect and refund" : "Refund"}>
          {row.needsPickup && <p className="text-muted">Wait until the goods are here. Check every unit and its batch number. Only units that can be sold go back into stock.</p>}
          {!may("refunds:create") && <p className="text-warning">Someone else has to approve the refund after this.</p>}
          <ActionForm action={completeReturn} submitLabel="Complete return">
            {hiddenId}
            {row.needsPickup && items.map((item) => <InspectionFields key={item.itemId} item={item} />)}
            <fieldset className="space-y-4">
              <legend className="mb-2 font-semibold">Units to refund</legend>
              {items.map((item) => {
                const max = Math.min(item.quantity, item.refundableQuantity);
                return <FormField key={item.itemId} label={item.name} name={`refund.${item.itemId}`} type="number" min={0} max={max} required defaultValue={max} hint={`Up to ${max}. Type 0 for no refund.`} />;
              })}
              {row.refundableShippingPaise > 0 && (
                <FormSelect label={`Delivery charge, ${formatPaise(row.refundableShippingPaise)}`} name="shipping" required defaultValue="no" options={[{ value: "no", label: "Keep it" }, { value: "yes", label: "Refund it" }]} />
              )}
            </fieldset>
          </ActionForm>
        </Panel>
      )}
      {status === "APPROVED" && may("returns:approve") && (
        <Panel title="Close without a refund">
          <Reveal title="The goods never came back">
            <ActionForm action={rejectReturn} submitLabel="Close as rejected" variant="danger">
              {hiddenId}
              <FormTextArea label="Reason, shown to the buyer" name="note" required maxLength={1000} />
            </ActionForm>
          </Reveal>
        </Panel>
      )}

      {row.inspections.length > 0 && (
        <Panel title="Inspection">
          <DataTable
            caption="Inspection"
            rows={row.inspections}
            rowKey={(line) => rowName(line.itemId, line.batchNumber)}
            empty="Nothing inspected."
            columns={[
              { header: "Product", cell: (line) => itemName(line.itemId) },
              { header: "Batch", cell: (line) => <span className="font-mono">{line.batchNumber}</span> },
              { header: "Back in stock", align: "right", cell: (line) => line.sellable },
              { header: "Thrown away", align: "right", cell: (line) => line.discarded },
              { header: "Note", cell: (line) => line.note ?? "" },
              { header: "Checked by", cell: (line) => line.by },
            ]}
          />
        </Panel>
      )}
      {row.refunds.length > 0 && (
        <Panel title="Refund">
          <ul className="space-y-2">
            {row.refunds.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center gap-3"><strong className="tabular-nums">{formatPaise(refund.amountPaise)}</strong><Badge tone={refundStatus[refund.status].tone}>{refundStatus[refund.status].label}</Badge></li>
            ))}
          </ul>
          {may("refunds:read") && <p><Link href="/refunds" className={textLink}>All refunds</Link></p>}
        </Panel>
      )}
    </div>
  );
}
