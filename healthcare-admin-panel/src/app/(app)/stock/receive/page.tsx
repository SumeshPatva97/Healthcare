import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel, SearchBox } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { receiveBatch } from "../actions";

export const metadata: Metadata = { title: "Receive a batch" };

export default async function ReceivePage({ searchParams }: PageProps<"/stock/receive">) {
  const session = await requireSession();
  const { q } = listQuery(await searchParams, []);
  const variants = session.permissions.includes("stock:create") ? await load(api.GET("/v1/admin/stock", { params: { query: { q, pageSize: 100 } } })) : null;
  if (!variants) return <NoAccess />;
  const { data, meta } = variants;
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Receive a batch</PageTitle>
      {(meta.total > data.length || q) && <SearchBox q={q} label="Find the product or SKU" />}
      <Panel title="From the pack">
        {data.length === 0 ? <p>No products match. Add the product and its variant first.</p> : (
          <ActionForm action={receiveBatch} submitLabel="Receive batch">
            <FormSelect label="Product" name="variantId" required defaultValue={data.length === 1 ? data[0]?.variant.id : ""} options={[{ value: "", label: "Choose a product" }, ...data.map(({ variant }) => ({ value: variant.id, label: `${variant.product}, ${variant.name} (${variant.sku})` }))]} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Batch number" name="batchNumber" required maxLength={60} />
              <FormField label="Units received" name="quantity" type="number" min={1} required />
              <FormField label="Made on" name="manufacturedOn" type="date" required />
              <FormField label="Expires on" name="expiresOn" type="date" required />
              <FormField label="MRP in rupees" name="mrpPaise" inputMode="decimal" required />
              <FormField label="Supplier bill number" name="reference" maxLength={60} />
            </div>
          </ActionForm>
        )}
      </Panel>
    </div>
  );
}
