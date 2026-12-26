import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { DataTable } from "@/components/ui/data-table";
import { ImagePicker } from "@/components/ui/image-picker";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import { RowsField } from "@/components/ui/rows-field";
import { Tick } from "@/components/ui/tick";
import { api, load } from "@/lib/api/server";
import { categoryOptions } from "@/lib/categories";
import { COUNTRIES } from "@/lib/countries";
import { formatDate, formatDateTime, formatPaise, paiseText, productStatus, words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addDocument, addImage, approveProduct, archiveProduct, removeDocument, restoreProduct, returnProduct, saveProduct, saveVariant, submitForReview } from "../actions";

export const metadata: Metadata = { title: "Product" };
const DOCUMENTS = ["FSSAI_LICENCE", "AYUSH_LICENCE", "LAB_REPORT", "LABEL_ARTWORK", "IMPORT_LICENCE", "OTHER"];
const DECISIONS = { SUBMITTED: "Sent for review", APPROVED: "Approved and published", RETURNED: "Returned to draft", ARCHIVED: "Archived", RESTORED: "Restored" } as const;
const summary = "cursor-pointer rounded-xl font-semibold";

export default async function ProductPage({ params }: PageProps<"/products/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const can = (permission: string) => session.permissions.includes(permission);
  const product = await load(api.GET("/v1/admin/products/{id}", { params: { path: { id } } }));
  if (!product) return <NoAccess />;
  const [brands, classes, categories, attributes, taxes, library] = await Promise.all([
    load(api.GET("/v1/admin/brands")),
    load(api.GET("/v1/admin/regulatory-classes")),
    load(api.GET("/v1/admin/categories")),
    load(api.GET("/v1/admin/attributes")),
    can("tax:read") ? load(api.GET("/v1/admin/tax-rates")) : null,
    can("cms:read") ? load(api.GET("/v1/admin/media", { params: { query: { pageSize: 60 } } })) : null,
  ]);
  const { status, compliance, version } = product;
  const mayEdit = can("products:update") && status !== "ARCHIVED" && (status !== "PUBLISHED" || can("products:approve"));
  const hidden = (
    <>
      <input type="hidden" name="id" value={product.id} />
      <input type="hidden" name="version" value={version} />
    </>
  );
  const images = [...product.images, ...(library?.data ?? []).filter((image) => !product.images.some((own) => own.id === image.id))];
  // Someone who cannot open tax rates still keeps the one that is set.
  const taxOptions = taxes?.data ?? (product.taxClass ? [product.taxClass] : []);
  const text = (name: keyof typeof compliance) => ({ name: `compliance.${name}`, defaultValue: (compliance[name] as string | null) ?? "" });

  const variantForm = (variant?: (typeof product.variants)[number]) => (
    <ActionForm action={saveVariant} submitLabel={variant ? "Save variant" : "Add variant"} variant="secondary" keepValues={Boolean(variant)}>
      {hidden}
      {variant && <input type="hidden" name="variantId" value={variant.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Variant name" name="name" required maxLength={120} defaultValue={variant?.name} hint="Such as 1 kg, Chocolate" />
        <FormField label="Net quantity on the label" name="netQuantity" required maxLength={60} defaultValue={variant?.netQuantity} />
        <FormField label="SKU" name="sku" required maxLength={60} defaultValue={variant?.sku} />
        <FormField label="Barcode" name="barcode" inputMode="numeric" maxLength={14} defaultValue={variant?.barcode ?? ""} />
        <FormField label="MRP in rupees" name="mrpPaise" inputMode="decimal" required defaultValue={paiseText(variant?.mrpPaise)} hint="Includes GST, as printed on the pack" />
        <FormField label="Packed weight in grams" name="weightGrams" type="number" min={1} required defaultValue={variant?.weightGrams} />
        <FormField label="Smallest business order" name="wholesaleMinQuantity" type="number" min={1} required defaultValue={variant?.wholesaleMinQuantity ?? 1} />
        <FormField label="Business orders in multiples of" name="wholesaleMultiple" type="number" min={1} required defaultValue={variant?.wholesaleMultiple ?? 1} />
        <FormField label="Warn when stock falls to" name="lowStockLevel" type="number" min={0} required defaultValue={variant?.lowStockLevel ?? 10} />
        <FormField label="Place in the list" name="position" type="number" min={0} defaultValue={variant?.position ?? product.variants.length} />
      </div>
      {attributes?.data.filter(({ values }) => values.length).map((attribute) => (
        <FormSelect
          key={attribute.id} label={attribute.name} name={`attributeValueIds.${attribute.id}`}
          defaultValue={variant?.attributes.find((item) => attribute.values.some(({ id: value }) => value === item.valueId))?.valueId ?? ""}
          options={[{ value: "", label: "Not set" }, ...attribute.values.map((value) => ({ value: value.id, label: value.value }))]}
        />
      ))}
      {variant && <Tick name="archived" label="Stop selling this variant" defaultChecked={variant.archived} />}
    </ActionForm>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={productStatus[status].tone}>{productStatus[status].label}</Badge>}>{product.name}</PageTitle>

      <Panel title="Review and publishing">
        {product.missing.length ? (
          <>
            <p className="font-semibold">{status === "PUBLISHED" ? "The rules have changed since this product was published. Now needed:" : "Still needed before this product can be sold:"}</p>
            <ul className="list-disc space-y-1 pl-6">{product.missing.map(({ key, label }) => <li key={key}>{label}</li>)}</ul>
          </>
        ) : status !== "ARCHIVED" && <p className="text-success">Every required detail and document is here.</p>}
        <div className="grid items-start gap-6 sm:grid-cols-2">
          {status === "DRAFT" && can("products:update") && product.missing.length === 0 && (
            <ActionForm action={submitForReview} submitLabel="Send for review">{hidden}</ActionForm>
          )}
          {status === "IN_REVIEW" && can("products:approve") && (
            <>
              <ActionForm action={approveProduct} submitLabel="Approve and publish">
                {hidden}
                <p className="text-muted">Check the claims, label and documents first. The product appears in the store at once.</p>
              </ActionForm>
              <ActionForm action={returnProduct} submitLabel="Return to draft" variant="secondary">
                {hidden}
                <FormTextArea label="What must change?" name="note" required maxLength={1000} />
              </ActionForm>
            </>
          )}
          {status === "ARCHIVED" && can("products:update") && <ActionForm action={restoreProduct} submitLabel="Bring back as a draft" variant="secondary">{hidden}</ActionForm>}
          {status !== "ARCHIVED" && can("products:delete") && <Reveal title="Archive this product"><ActionForm action={archiveProduct} submitLabel="Archive product" variant="danger">{hidden}</ActionForm></Reveal>}
        </div>
        {status === "PUBLISHED" && !mayEdit && <p className="text-muted">This product is on sale. Only someone who can approve products may change it.</p>}
      </Panel>

      {mayEdit ? (
        <Panel title="Details">
          <ActionForm action={saveProduct} submitLabel="Save details" keepValues>
            {hidden}
            {/* The keys below start a list again when the saved one has changed, for example after an upload. Otherwise the old list would be saved over it. */}
            <FormField label="Product name" name="name" required maxLength={200} defaultValue={product.name} />
            <FormField label="Web address" name="slug" required maxLength={160} defaultValue={product.slug} hint="Small letters, numbers and hyphens" />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormSelect label="Brand" name="brandId" required defaultValue={product.brand.id} options={(brands?.data ?? []).filter((brand) => !brand.archived || brand.id === product.brand.id).map((brand) => ({ value: brand.id, label: brand.name }))} />
              <FormSelect label="Classification" name="classKey" required defaultValue={product.classification.key} options={(classes?.data ?? []).map(({ key, name }) => ({ value: key, label: name }))} />
              <FormSelect label="HSN code" name="taxClassId" defaultValue={product.taxClass?.id ?? ""} options={[{ value: "", label: "Not set" }, ...taxOptions.map((tax) => ({ value: tax.id, label: `${tax.hsnCode}, ${tax.name}` }))]} />
              <FormSelect label="Country of origin" name="compliance.countryOfOrigin" defaultValue={compliance.countryOfOrigin ?? ""} options={[{ value: "", label: "Not set" }, ...COUNTRIES]} />
            </div>
            <div>
              <p className="mb-1.5 font-semibold">Categories</p>
              <CheckboxGroup key={product.categories.map(({ id: category }) => category).join()} legend="Categories" name="categoryIds" selected={product.categories.map(({ id: category }) => category)} options={categoryOptions(categories?.data ?? [])} />
            </div>
            <FormField label="Short description" name="summary" maxLength={300} defaultValue={product.summary ?? ""} />
            <FormTextArea label="Description" name="description" rows={8} maxLength={20000} defaultValue={product.description ?? ""} hint="Do not promise to treat or cure any disease." />
            <FormField label="Other words people search for" name="searchKeywords" maxLength={500} defaultValue={product.searchKeywords ?? ""} />
            <ImagePicker key={product.images.map(({ id: image }) => image).join()} name="imageIds" legend="Images, in the order you choose them" multiple images={images} selected={product.images.map(({ id: image }) => image)} />

            <h3 className="pt-2 text-lg font-bold">Label information</h3>
            <FormTextArea label="How to use" {...text("usage")} maxLength={5000} />
            <FormTextArea label="Warnings" {...text("warnings")} maxLength={5000} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Allergens" {...text("allergens")} maxLength={500} />
              <FormField label="Storage" {...text("storage")} maxLength={500} />
              <FormField label="Best before" {...text("bestBefore")} maxLength={200} hint="Such as 18 months from manufacture" />
              <FormField label="Serving size" {...text("servingSize")} maxLength={60} />
              <FormField label="FSSAI or AYUSH licence number" {...text("licenceNumber")} maxLength={60} />
              <FormSelect
                label="Contains a Schedule E(1) ingredient?" name="compliance.containsScheduleE1" hint="Such products need a prescription and cannot be sold here."
                defaultValue={compliance.containsScheduleE1 === null ? "" : compliance.containsScheduleE1 ? "yes" : "no"}
                options={[{ value: "", label: "Not checked yet" }, { value: "no", label: "No" }, { value: "yes", label: "Yes" }]}
              />
              <FormField label="Manufacturer" {...text("manufacturerName")} maxLength={200} />
              <FormField label="Manufacturer address" {...text("manufacturerAddress")} maxLength={500} />
              <FormField label="Marketed by" {...text("marketerName")} maxLength={200} />
              <FormField label="Marketer address" {...text("marketerAddress")} maxLength={500} />
            </div>
            <RowsField key={`ingredients ${JSON.stringify(product.ingredients)}`} name="ingredients" legend="Ingredients" addLabel="Add an ingredient" max={120} rows={product.ingredients.map((row) => ({ name: row.name, quantity: row.quantity ?? "" }))} columns={[{ key: "name", label: "Ingredient", wide: true }, { key: "quantity", label: "Quantity" }]} />
            <RowsField
              key={`nutrients ${JSON.stringify(product.nutrients)}`} name="nutrients" legend="Nutrition facts" addLabel="Add a nutrient" max={60} rows={product.nutrients.map((row) => ({ name: row.name, per100: row.per100 ?? "", perServing: row.perServing ?? "" }))}
              columns={[{ key: "name", label: "Nutrient", wide: true }, { key: "per100", label: "Per 100 g or ml" }, { key: "perServing", label: "Per serving" }]}
            />
          </ActionForm>
        </Panel>
      ) : (
        <Panel title="Details">
          <Details items={[["Brand", product.brand.name], ["Classification", product.classification.name], ["Categories", product.categories.map(({ name }) => name).join(", ") || null], ["HSN code", product.taxClass?.hsnCode], ["Manufacturer", compliance.manufacturerName], ["Licence number", compliance.licenceNumber], ["Allergens", compliance.allergens], ["Country of origin", compliance.countryOfOrigin]]} />
          <p className="whitespace-pre-line">{product.description}</p>
        </Panel>
      )}

      {mayEdit && (
        <Panel title="Add an image">
          <ActionForm action={addImage} submitLabel="Upload image" variant="secondary">
            {hidden}
            <FormField label="JPEG, PNG or WebP, up to 5 MB" name="file" type="file" accept="image/jpeg,image/png,image/webp" required />
            <FormField label="Describe the image" name="alt" required maxLength={300} hint="For people who cannot see it, such as Front of the 1 kg pack" />
          </ActionForm>
        </Panel>
      )}

      <Panel title="Variants">
        <ul className="space-y-3">
          {product.variants.map((variant) => (
            <li key={variant.id} className="rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p><strong>{variant.name}</strong> <span className="font-mono text-sm text-muted">{variant.sku}</span></p>
                <p className="flex flex-wrap items-center gap-3">MRP {formatPaise(variant.mrpPaise)} {variant.archived ? <Badge tone="danger">Not sold</Badge> : !variant.hasRetailPrice && <Badge tone="warning">No retail price</Badge>}</p>
              </div>
              {mayEdit && <details className="mt-2"><summary className={summary}>Change</summary><div className="pt-4">{variantForm(variant)}</div></details>}
            </li>
          ))}
        </ul>
        {product.variants.length === 0 && <p className="text-muted">No variants yet. A product needs at least one.</p>}
        {can("pricing:read") && product.variants.length > 0 && <p>Prices are set under <Link href="/pricing" className={textLink}>pricing</Link>.</p>}
        {mayEdit && <details open={product.variants.length === 0}><summary className={summary}>Add a variant</summary><div className="pt-4">{variantForm()}</div></details>}
      </Panel>

      <Panel title="Documents">
        <DataTable
          caption="Documents"
          rows={product.documents}
          rowKey={(row) => row.id}
          empty="No documents yet."
          columns={[
            { header: "Document", cell: (row) => words(row.kind) },
            { header: "File", cell: (row) => <a href={`/products/${product.id}/documents/${row.id}`} className={textLink}>{row.fileName}</a> },
            { header: "Valid until", cell: (row) => (row.expiresOn ? formatDate(row.expiresOn) : <span className="text-muted">No end date</span>) },
            ...(mayEdit ? [{ header: "Action", cell: (row: (typeof product.documents)[number]) => <Reveal title="Remove"><ActionForm action={removeDocument} submitLabel={`Remove ${row.fileName}`} variant="danger" className="">{hidden}<input type="hidden" name="documentId" value={row.id} /></ActionForm></Reveal> }] : []),
          ]}
        />
        {mayEdit && (
          <ActionForm action={addDocument} submitLabel="Add document" variant="secondary">
            {hidden}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormSelect label="Document" name="kind" required options={DOCUMENTS.map((value) => ({ value, label: words(value) }))} />
              <FormField label="Valid until" name="expiresOn" type="date" />
            </div>
            <FormField label="PDF, JPEG or PNG, up to 5 MB" name="file" type="file" accept="application/pdf,image/jpeg,image/png" required />
          </ActionForm>
        )}
      </Panel>

      <Panel title="History">
        {product.history.length === 0 && <p className="text-muted">No review steps yet.</p>}
        <ol className="space-y-4">
          {product.history.map((item) => (
            <li key={item.createdAt} className="border-l-2 border-line pl-4">
              <p className="font-semibold">{DECISIONS[item.decision]}</p>
              <p className="text-sm text-muted">{item.by}, {formatDateTime(item.createdAt)}</p>
              {item.note && <p className="mt-1 whitespace-pre-line">{item.note}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
