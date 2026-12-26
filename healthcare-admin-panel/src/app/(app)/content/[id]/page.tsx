import type { Metadata } from "next";
import { BlockEditor } from "@/components/block-editor";
import { ActionForm, FormField, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ImagePicker } from "@/components/ui/image-picker";
import { Details, NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { categoryOptions } from "@/lib/categories";
import { formatDateTime, pageStatus } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { archivePage, changeSlug, previewPage, publishPage, restoreVersion, savePage, schedulePage, unpublishPage } from "../actions";

export const metadata: Metadata = { title: "Edit page" };

export default async function EditPage({ params }: PageProps<"/content/[id]">) {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const page = await load(api.GET("/v1/admin/pages/{id}", { params: { path: { id: (await params).id } } }));
  if (!page) return <NoAccess />;
  const all = { params: { query: { pageSize: 100 } } };
  const [library, products, categories] = await Promise.all([
    load(api.GET("/v1/admin/media", all)),
    can("products:read") ? load(api.GET("/v1/admin/products", { params: { query: { pageSize: 100, status: "PUBLISHED" } } })) : null,
    can("products:read") ? load(api.GET("/v1/admin/categories")) : null,
  ]);
  const { latest, status } = page;
  // What the page already uses stays a choice, also when it is too old for the list or no longer on sale. Otherwise saving would drop it.
  const used = [latest.cover, ...latest.blocks.map((block) => ("image" in block ? block.image : null))].filter((image) => image !== null);
  const images = [...new Map([...used, ...(library?.data ?? [])].map((image) => [image.id, image])).values()];
  const withChosen = (options: { value: string; label: string }[], chosen: string[]) => [
    ...options,
    ...[...new Set(chosen)].filter((id) => !options.some(({ value }) => value === id)).map((id) => ({ value: id, label: "Chosen earlier, not in this list" })),
  ];
  const hiddenId = <input type="hidden" name="id" value={page.id} />;
  const version = (number: number) => <input type="hidden" name="number" value={number} />;
  const mayEdit = can("cms:update") && status !== "ARCHIVED";
  const mayPublish = can("cms:approve") && status !== "ARCHIVED";
  const fixed = ["home", "terms", "privacy-policy"].includes(page.slug);

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={pageStatus[status].tone}>{pageStatus[status].label}</Badge>}>{latest.title}</PageTitle>
      <Panel title="Publishing">
        <Details
          items={[
            ["Address", page.path], ["Latest version", String(latest.number)], ["Visitors see", page.publishedNumber ? `Version ${page.publishedNumber}` : "Nothing yet"],
            ["Scheduled", page.scheduledAt ? `Version ${page.scheduledNumber}, ${formatDateTime(page.scheduledAt)}` : "No"],
          ]}
        />
        <div className="flex flex-wrap items-start gap-4">
          {/* A plain form that opens the website, so it gets a tab of its own. */}
          <ActionForm action={previewPage} submitLabel={`Preview version ${latest.number}`} variant="secondary">{hiddenId}{version(latest.number)}</ActionForm>
          {mayPublish && page.publishedNumber !== latest.number && <ActionForm action={publishPage} submitLabel={`Publish version ${latest.number}`}>{hiddenId}{version(latest.number)}</ActionForm>}
          {mayPublish && page.publishedNumber && <ActionForm action={unpublishPage} submitLabel="Hide from visitors" variant="danger">{hiddenId}</ActionForm>}
          {mayPublish && page.scheduledAt && <ActionForm action={schedulePage} submitLabel="Cancel schedule" variant="secondary">{hiddenId}{version(latest.number)}<input type="hidden" name="cancel" value="yes" /></ActionForm>}
        </div>
        {mayPublish && page.publishedNumber !== latest.number && (
          <ActionForm action={schedulePage} submitLabel={`Schedule version ${latest.number}`} variant="secondary" className="flex flex-wrap items-end gap-3">
            {hiddenId}{version(latest.number)}
            <FormField label="Publish later, Indian time" name="at" type="datetime-local" required />
          </ActionForm>
        )}
        {!mayPublish && status !== "ARCHIVED" && <p className="text-muted">Save your draft, then ask someone who can publish to check it.</p>}
      </Panel>

      {mayEdit && (
        <Panel title="Edit">
          <ActionForm action={savePage} submitLabel="Save draft" keepValues>
            {/* The key fills the boxes again when another version becomes the latest. It is inside the form, so the form's message stays. */}
            <div key={latest.number} className="space-y-5">
            {hiddenId}
            <input type="hidden" name="basedOn" value={latest.number} />
            <FormField label="Title" name="title" required maxLength={200} defaultValue={latest.title} />
            <BlockEditor
              blocks={latest.blocks} images={images}
              products={withChosen((products?.data ?? []).map(({ id, name }) => ({ value: id, label: name })), latest.blocks.flatMap((block) => (block.type === "products" ? block.productIds : [])))}
              categories={withChosen(categoryOptions(categories?.data ?? []), latest.blocks.flatMap((block) => (block.type === "categories" ? block.categoryIds : [])))}
            />
            <h3 className="pt-2 text-lg font-bold">Search and sharing</h3>
            <FormTextArea label="Short summary" name="excerpt" maxLength={400} defaultValue={latest.excerpt ?? ""} hint="Shown in lists of articles" />
            <FormField label="Title for search engines" name="seoTitle" maxLength={70} defaultValue={latest.seoTitle ?? ""} />
            <FormField label="Description for search engines" name="seoDescription" maxLength={170} defaultValue={latest.seoDescription ?? ""} />
            <ImagePicker name="coverId" legend="Cover image (optional)" images={images} selected={latest.cover ? [latest.cover.id] : []} />
            </div>
          </ActionForm>
        </Panel>
      )}

      <Panel title="Earlier versions">
        <DataTable
          caption="Versions"
          rows={page.versions}
          rowKey={(row) => String(row.number)}
          empty="No versions."
          columns={[
            { header: "Version", align: "right", cell: (row) => row.number },
            { header: "Title", cell: (row) => row.title },
            { header: "By", cell: (row) => row.by ?? "Starter page" },
            { header: "Saved", cell: (row) => formatDateTime(row.createdAt) },
            { header: "Action", cell: (row) => mayEdit && row.number !== latest.number && <ActionForm action={restoreVersion} submitLabel="Copy into a new draft" variant="secondary" className="">{hiddenId}{version(row.number)}</ActionForm> },
          ]}
        />
      </Panel>

      {mayPublish && !fixed && (
        <Panel title="Address">
          <ActionForm action={changeSlug} submitLabel="Change address" variant="secondary">
            {hiddenId}
            <FormField label="Web address" name="slug" required maxLength={160} defaultValue={page.slug} hint="If the page was public, the old address keeps working." />
          </ActionForm>
        </Panel>
      )}
      {can("cms:delete") && (page.kind === "PAGE" || page.kind === "ARTICLE") && !page.publishedNumber && !page.scheduledAt && (
        <ActionForm action={archivePage} submitLabel={status === "ARCHIVED" ? "Bring back" : "Archive"} variant={status === "ARCHIVED" ? "secondary" : "danger"}>
          {hiddenId}
          <input type="hidden" name="archived" value={status === "ARCHIVED" ? "no" : "yes"} />
        </ActionForm>
      )}
    </div>
  );
}
