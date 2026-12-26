import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Picture } from "@/components/ui/image";
import { linkButton, ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, productStatus } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Products" };
const STATUSES = ["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"] as const;

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const session = await requireSession();
  const query = listQuery(await searchParams, STATUSES);
  const result = await load(api.GET("/v1/admin/products", { params: { query } }));
  if (!result) return <NoAccess />;
  const actions = session.permissions.includes("products:create") && (
    <span className="flex flex-wrap items-center gap-4">
      <Link href="/products/import" className={textLink}>Import a file</Link>
      <Link href="/products/new" className={linkButton}>Add a product</Link>
    </span>
  );
  return (
    <div className="space-y-6">
      <PageTitle action={actions}>Products</PageTitle>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by name, brand, SKU or barcode" statuses={STATUSES.map((value) => ({ value, label: productStatus[value].label }))} />
      <ListExport list="products" session={session} />
      <DataTable
        caption="Products"
        rows={result.data}
        rowKey={(row) => row.id}
        empty="No products here yet."
        columns={[
          { header: "Image", cell: (row) => (row.image ? <Picture image={row.image} className="size-12" /> : <span className="text-muted">None</span>) },
          { header: "Product", cell: (row) => <><Link href={`/products/${row.id}`} className={textLink}>{row.name}</Link><span className="block text-sm text-muted">{row.brand}</span></> },
          { header: "Classification", cell: (row) => row.classification },
          { header: "Status", cell: (row) => <Badge tone={productStatus[row.status].tone}>{productStatus[row.status].label}</Badge> },
          { header: "Variants", align: "right", cell: (row) => row.variantCount },
          { header: "Can be sold", align: "right", cell: (row) => row.sellable },
          { header: "Changed", cell: (row) => formatDate(row.updatedAt) },
        ]}
      />
      <Pager meta={result.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
