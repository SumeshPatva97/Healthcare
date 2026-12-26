import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { RowsField } from "@/components/ui/rows-field";
import { api, load } from "@/lib/api/server";
import { formatPaise, paiseText } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { savePrices } from "../actions";

export const metadata: Metadata = { title: "Price list" };

export default async function PriceListPage({ params, searchParams }: PageProps<"/pricing/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const query = listQuery(await searchParams, ["WITHOUT"]);
  const [lists, prices] = await Promise.all([
    load(api.GET("/v1/admin/price-lists")),
    load(api.GET("/v1/admin/price-lists/{id}/prices", { params: { path: { id }, query: { page: query.page, q: query.q, onlyWithout: query.status && "true" } } })),
  ]);
  const list = lists?.data.find((row) => row.id === id);
  if (!list || !prices) return <NoAccess />;
  const mayChange = session.permissions.includes("pricing:update");
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>{list.name} prices</PageTitle>
      <p className="text-muted">{list.kind === "RETAIL" ? "Prices include GST and cannot be above the MRP." : "Prices are without GST. A product without a price here uses the default wholesale price, or else the retail price."}</p>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by product or SKU" statuses={[{ value: "WITHOUT", label: "Without a price" }]} />
      {prices.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No products match.</p>}
      <ul className="space-y-4">
        {prices.data.map((row) => (
          <li key={row.variantId} className="rounded-2xl border border-line bg-surface p-5">
            <p><Link href={`/products/${row.productId}`} className={textLink}>{row.product}</Link>, {row.variant}</p>
            <p className="mb-3 text-sm text-muted"><span className="font-mono">{row.sku}</span>, MRP {formatPaise(row.mrpPaise)}</p>
            {mayChange ? (
              <ActionForm action={savePrices} submitLabel="Save" variant="secondary" className="space-y-3">
                <input type="hidden" name="id" value={list.id} />
                <input type="hidden" name="variantId" value={row.variantId} />
                <RowsField
                  key={JSON.stringify(row.breaks)} name="breaks" legend={`Prices for ${row.sku}`} addLabel="Add a quantity price" max={10}
                  rows={row.breaks.length ? row.breaks.map((item) => ({ minQuantity: String(item.minQuantity), pricePaise: paiseText(item.pricePaise) })) : [{ minQuantity: "1", pricePaise: "" }]}
                  columns={[{ key: "minQuantity", label: "From quantity", type: "number" }, { key: "pricePaise", label: "Price for one, in rupees", inputMode: "decimal" }]}
                />
              </ActionForm>
            ) : (
              <p>{row.breaks.map((item) => `${item.minQuantity}+: ${formatPaise(item.pricePaise)}`).join(", ") || "No price"}</p>
            )}
          </li>
        ))}
      </ul>
      <Pager meta={prices.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
