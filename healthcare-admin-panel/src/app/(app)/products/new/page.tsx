import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { requireSession } from "@/lib/session";
import { createProduct } from "../actions";

export const metadata: Metadata = { title: "Add a product" };

export default async function NewProductPage() {
  if (!(await requireSession()).permissions.includes("products:create")) return <NoAccess />;
  const [brands, classes] = await Promise.all([load(api.GET("/v1/admin/brands")), load(api.GET("/v1/admin/regulatory-classes"))]);
  if (!brands || !classes) return <NoAccess />;
  const active = brands.data.filter(({ archived }) => !archived);
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle>Add a product</PageTitle>
      <Panel title="Start a draft">
        {active.length === 0 ? (
          <p>Add a brand first, under <Link href="/catalogue" className={textLink}>catalogue setup</Link>.</p>
        ) : (
          <ActionForm action={createProduct} submitLabel="Create draft">
            <FormField label="Product name" name="name" required maxLength={200} />
            <FormSelect label="Brand" name="brandId" required defaultValue="" options={[{ value: "", label: "Choose a brand" }, ...active.map(({ id, name }) => ({ value: id, label: name }))]} />
            <FormSelect
              label="Classification" name="classKey" required defaultValue="" hint="It decides which details and documents are needed before the product can be sold."
              options={[{ value: "", label: "Choose a classification" }, ...classes.data.map(({ key, name }) => ({ value: key, label: name }))]}
            />
          </ActionForm>
        )}
      </Panel>
    </div>
  );
}
