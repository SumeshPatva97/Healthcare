import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { categoryOptions } from "@/lib/categories";
import { words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addAttribute, addAttributeValue, saveBrand, saveCategory, saveRequirements, setArchived } from "./actions";

export const metadata: Metadata = { title: "Catalogue setup" };
const FIELDS = { usage: "Usage directions", warnings: "Warnings", allergens: "Allergens", storage: "Storage directions", bestBefore: "Best before", servingSize: "Serving size", licenceNumber: "Licence number", ingredients: "Ingredients", nutrients: "Nutrition facts" };
const DOCUMENTS = ["FSSAI_LICENCE", "AYUSH_LICENCE", "LAB_REPORT", "LABEL_ARTWORK", "IMPORT_LICENCE"];
const summary = "cursor-pointer rounded-xl font-semibold";
const item = "rounded-xl border border-line p-4";

export default async function CataloguePage() {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const [brands, categories, attributes, classes] = await Promise.all([
    load(api.GET("/v1/admin/brands")), load(api.GET("/v1/admin/categories")), load(api.GET("/v1/admin/attributes")), load(api.GET("/v1/admin/regulatory-classes")),
  ]);
  if (!brands || !categories || !attributes || !classes) return <NoAccess />;
  const mayAdd = can("products:create");
  const mayChange = can("products:update");

  const brandForm = (brand?: (typeof brands.data)[number]) => (
    <ActionForm action={saveBrand} submitLabel={brand ? "Save brand" : "Add brand"} variant="secondary" className="space-y-4 pt-4">
      {brand && <input type="hidden" name="id" value={brand.id} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Name" name="name" required maxLength={120} defaultValue={brand?.name} />
        <FormField label="Web address" name="slug" required maxLength={140} defaultValue={brand?.slug} hint="Such as good-health" />
        <FormSelect label="Whose brand is it?" name="ownership" required defaultValue={brand?.ownership ?? "OWNED"} options={[{ value: "OWNED", label: "Our own" }, { value: "THIRD_PARTY", label: "Another company's" }]} />
      </div>
    </ActionForm>
  );
  const parentOptions = (category?: (typeof categories.data)[number]) => {
    const options = categoryOptions(categories.data).filter(({ value }) => value !== category?.id);
    // An archived parent is not a choice, but saving must not move the category out of it.
    const parent = categories.data.find(({ id }) => id === category?.parentId);
    return parent && !options.some(({ value }) => value === parent.id) ? [...options, { value: parent.id, label: parent.name }] : options;
  };
  const categoryForm = (category?: (typeof categories.data)[number]) => (
    <ActionForm action={saveCategory} submitLabel={category ? "Save category" : "Add category"} variant="secondary" className="space-y-4 pt-4">
      {category && <input type="hidden" name="id" value={category.id} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Name" name="name" required maxLength={120} defaultValue={category?.name} />
        <FormField label="Web address" name="slug" required maxLength={140} defaultValue={category?.slug} />
        <FormSelect label="Inside" name="parentId" defaultValue={category?.parentId ?? ""} options={[{ value: "", label: "Nothing, it is a main category" }, ...parentOptions(category)]} />
        <FormField label="Place in the list" name="position" type="number" min={0} defaultValue={category?.position ?? 0} />
        <FormField label="Shelf life to keep, in %" name="minShelfPercent" type="number" min={0} max={90} defaultValue={category?.minShelfPercent ?? ""} hint="Empty uses the general setting" />
        <FormField label="Shelf life to keep, in days" name="minShelfDays" type="number" min={0} max={365} defaultValue={category?.minShelfDays ?? ""} hint="Empty uses the general setting" />
      </div>
      <FormTextArea label="Text above the products" name="description" rows={4} maxLength={2000} defaultValue={category?.description ?? ""} hint="Shown on the category's page in the store. Leave an empty line between paragraphs." />
    </ActionForm>
  );
  const archiveForm = (kind: "brands" | "categories", row: { id: string; archived: boolean }) =>
    can("products:delete") && (
      <ActionForm action={setArchived} submitLabel={row.archived ? "Use again" : "Archive"} variant={row.archived ? "secondary" : "danger"} className="pt-4">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={row.id} />
        <input type="hidden" name="archived" value={row.archived ? "no" : "yes"} />
      </ActionForm>
    );
  const requirements = (row: (typeof classes.data)[number]) => (
    <>
      <p className="font-semibold">Details</p>
      <CheckboxGroup key={`fields ${row.fields.join()}`} legend={`Details for ${row.name}`} name="fields" selected={row.fields} options={Object.entries(FIELDS).map(([value, label]) => ({ value, label }))} />
      <p className="font-semibold">Documents</p>
      <CheckboxGroup key={`documents ${row.documents.join()}`} legend={`Documents for ${row.name}`} name="documents" selected={row.documents} options={DOCUMENTS.map((value) => ({ value, label: words(value) }))} />
    </>
  );
  const labels = new Map(categoryOptions(categories.data).map(({ value, label }) => [value, label]));

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Catalogue setup</PageTitle>
      <Panel title="Brands">
        <ul className="space-y-3">
          {brands.data.map((brand) => (
            <li key={brand.id} className={item}>
              <p className="flex flex-wrap items-center gap-3"><strong>{brand.name}</strong> <span className="text-muted">{brand.ownership === "OWNED" ? "Our own" : "Another company's"}, {brand.productCount} products</span> {brand.archived && <Badge tone="danger">Archived</Badge>}</p>
              {mayChange && <details className="mt-2"><summary className={summary}>Change</summary>{brandForm(brand)}{archiveForm("brands", brand)}</details>}
            </li>
          ))}
        </ul>
        {mayAdd && <details open={brands.data.length === 0}><summary className={summary}>Add a brand</summary>{brandForm()}</details>}
      </Panel>
      <Panel title="Categories">
        <ul className="space-y-3">
          {categories.data.map((category) => (
            <li key={category.id} className={item}>
              <p className="flex flex-wrap items-center gap-3"><strong>{labels.get(category.id) ?? category.name}</strong> <span className="text-muted">{category.productCount} products</span> {category.archived && <Badge tone="danger">Archived</Badge>}</p>
              {mayChange && <details className="mt-2"><summary className={summary}>Change</summary>{categoryForm(category)}{archiveForm("categories", category)}</details>}
            </li>
          ))}
        </ul>
        {mayAdd && <details open={categories.data.length === 0}><summary className={summary}>Add a category</summary>{categoryForm()}</details>}
      </Panel>
      <Panel title="What variants differ in">
        <p className="text-muted">Such as Flavour or Pack size. Customers choose from these on the product page.</p>
        <ul className="space-y-3">
          {attributes.data.map((attribute) => (
            <li key={attribute.id} className={item}>
              <p><strong>{attribute.name}:</strong> {attribute.values.map(({ value }) => value).join(", ") || <span className="text-muted">no values yet</span>}</p>
              {mayAdd && (
                <ActionForm action={addAttributeValue} submitLabel="Add value" variant="secondary" className="mt-3 flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={attribute.id} />
                  <FormField label={`New value for ${attribute.name}`} name="value" required maxLength={80} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
        {mayAdd && <ActionForm action={addAttribute} submitLabel="Add" variant="secondary" className="flex flex-wrap items-end gap-3"><FormField label="New attribute" name="name" required maxLength={80} /></ActionForm>}
      </Panel>
      <Panel title="Classifications">
        <p className="text-muted">A product cannot be sold until it has everything ticked for its classification. Your compliance adviser should confirm these lists.</p>
        {classes.data.map((row) => (
          <details key={row.key} className={item}>
            <summary className={summary}>{row.name}: {row.fields.length} details, {row.documents.length} documents</summary>
            {can("compliance:update") ? (
              <ActionForm action={saveRequirements} submitLabel={`Save ${row.name}`} variant="secondary" keepValues className="space-y-4 pt-4">
                <input type="hidden" name="key" value={row.key} />
                {requirements(row)}
              </ActionForm>
            ) : <fieldset disabled className="space-y-4 pt-4">{requirements(row)}</fieldset>}
          </details>
        ))}
      </Panel>
    </div>
  );
}
