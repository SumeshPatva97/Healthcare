import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { requireSession } from "@/lib/session";
import { addPriceList } from "./actions";
import { PricingTabs } from "./tabs";

export const metadata: Metadata = { title: "Pricing" };

export default async function PricingPage() {
  const session = await requireSession();
  const lists = await load(api.GET("/v1/admin/price-lists"));
  if (!lists) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Pricing</PageTitle>
      <PricingTabs current="/pricing" />
      <DataTable
        caption="Price lists"
        rows={lists.data}
        rowKey={(row) => row.id}
        empty="No price lists."
        columns={[
          { header: "Name", cell: (row) => <Link href={`/pricing/${row.id}`} className={textLink}>{row.name}</Link> },
          { header: "Prices", cell: (row) => (row.kind === "RETAIL" ? "Include GST" : "Without GST") },
          { header: "Used by", cell: (row) => (row.isDefault ? (row.kind === "RETAIL" ? "Every retail customer" : "Every business without its own list") : `${row.businessCount} chosen businesses`) },
          { header: "Prices set", align: "right", cell: (row) => row.priceCount },
        ]}
      />
      {session.permissions.includes("pricing:create") && (
        <Panel title="Add a list for chosen businesses">
          <ActionForm action={addPriceList} submitLabel="Add price list" variant="secondary">
            <FormField label="Name" name="name" required maxLength={120} hint="Then choose it on the page of a business account" />
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
