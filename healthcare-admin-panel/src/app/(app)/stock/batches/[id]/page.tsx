import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { batchState, formatDate, formatDateTime, formatPaise } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { blockBatch, moveStock, recallBatch, unblockBatch } from "../../actions";

export const metadata: Metadata = { title: "Batch" };
const TYPES = { RECEIPT: "Received", SALE: "Sold", RETURN: "Returned", ADJUSTMENT: "Count corrected", DAMAGE: "Damaged" };

export default async function BatchPage({ params }: PageProps<"/stock/batches/[id]">) {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const batch = await load(api.GET("/v1/admin/batches/{id}", { params: { path: { id: (await params).id } } }));
  if (!batch) return <NoAccess />;
  const hiddenId = <input type="hidden" name="id" value={batch.id} />;
  const reason = <FormField label="Reason" name="reason" required maxLength={500} />;
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={batchState[batch.sellable].tone}>{batchState[batch.sellable].label}</Badge>}>Batch {batch.batchNumber}</PageTitle>
      <Panel title="Batch">
        <Details
          items={[
            ["Product", `${batch.variant.product}, ${batch.variant.name}`], ["SKU", batch.variant.sku], ["In the warehouse", String(batch.onHand)], ["Held for customers", String(batch.reserved)],
            ["Made", formatDate(batch.manufacturedOn)], ["Expires", formatDate(batch.expiresOn)], ["Sold until", formatDate(batch.sellUntil)], ["MRP on the pack", formatPaise(batch.mrpPaise)],
          ]}
        />
        {batch.recalls.map((recall) => <p key={recall.createdAt} className="text-danger">Recalled by {recall.by}, {formatDateTime(recall.createdAt)}: {recall.reason}</p>)}
      </Panel>
      {can("stock:update") && (
        <Panel title="Change the quantity">
          <ActionForm action={moveStock} submitLabel="Save change" variant="secondary">
            {hiddenId}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormSelect
                label="What happened?" name="type" required
                options={[...(batch.status === "RECALLED" ? [] : [{ value: "RECEIPT", label: "More units received" }, { value: "ADD", label: "Count was too low, add units" }]), { value: "REMOVE", label: "Count was too high, remove units" }, { value: "DAMAGE", label: "Units damaged or thrown away" }]}
              />
              <FormField label="Units" name="quantity" type="number" min={1} required />
              {reason}
              <FormField label="Bill or reference number" name="reference" maxLength={60} />
            </div>
          </ActionForm>
        </Panel>
      )}
      {batch.status === "ACTIVE" && can("stock:update") && <Panel title="Stop selling for now"><ActionForm action={blockBatch} submitLabel="Block batch" variant="danger">{hiddenId}{reason}</ActionForm></Panel>}
      {batch.status === "BLOCKED" && can("stock:approve") && <Panel title="Sell again"><ActionForm action={unblockBatch} submitLabel="Unblock batch" variant="secondary">{hiddenId}{reason}</ActionForm></Panel>}
      {batch.status !== "RECALLED" && can("recalls:create") && (
        <Panel title="Recall">
          <p className="text-muted">Use this when the batch may be unsafe. It can never be sold again, and this cannot be undone.</p>
          <ActionForm action={recallBatch} submitLabel="Recall batch" variant="danger">{hiddenId}{reason}</ActionForm>
        </Panel>
      )}
      <Panel title="Stock movements">
        <DataTable
          caption="Stock movements, latest first"
          rows={batch.movements}
          rowKey={(row) => row.id}
          empty="No movements."
          columns={[
            { header: "When", cell: (row) => formatDateTime(row.createdAt) },
            { header: "What", cell: (row) => TYPES[row.type] },
            { header: "Units", align: "right", cell: (row) => (row.quantity > 0 ? `+${row.quantity}` : row.quantity) },
            { header: "Reason", cell: (row) => [row.reason, row.reference].filter(Boolean).join(", ") },
            { header: "By", cell: (row) => row.by ?? "System" },
          ]}
        />
        <p className="text-sm text-muted">Movements can never be changed or deleted.</p>
      </Panel>
    </div>
  );
}
