import type { Metadata } from "next";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { Picture } from "@/components/ui/image";
import { ListFilters, NoAccess, Pager, PageTitle, Panel } from "@/components/ui/page-parts";
import { Tick } from "@/components/ui/tick";
import { api, load } from "@/lib/api/server";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { saveMedia, uploadMedia } from "../content/actions";

export const metadata: Metadata = { title: "Media library" };

export default async function MediaPage({ searchParams }: PageProps<"/media">) {
  const session = await requireSession();
  const query = listQuery(await searchParams, ["HIDDEN"]);
  const media = await load(api.GET("/v1/admin/media", { params: { query: { page: query.page, q: query.q, archived: query.status ? "true" : "false" } } }));
  if (!media) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Media library</PageTitle>
      {session.permissions.includes("cms:create") && (
        <Panel title="Add an image">
          <ActionForm action={uploadMedia} submitLabel="Upload image" variant="secondary">
            <FormField label="JPEG, PNG or WebP, up to 5 MB" name="file" type="file" accept="image/jpeg,image/png,image/webp" required />
            <FormField label="Describe the image" name="alt" required maxLength={300} hint="For people who cannot see it" />
          </ActionForm>
        </Panel>
      )}
      <ListFilters q={query.q} status={query.status} searchLabel="Search by description or file name" statuses={[{ value: "HIDDEN", label: "Hidden from the library" }]} />
      {media.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No images here yet.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {media.data.map((image) => (
          <li key={image.id} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <Picture image={image} className="h-40 w-full" />
            <p className="text-sm break-all text-muted">{image.fileName}, {image.width} × {image.height}</p>
            {session.permissions.includes("cms:update") && (
              <ActionForm action={saveMedia} submitLabel="Save" variant="secondary" keepValues className="space-y-3">
                <input type="hidden" name="id" value={image.id} />
                <FormField label="Description" name="alt" required maxLength={300} defaultValue={image.alt} />
                <Tick name="archived" label="Hide from the library" defaultChecked={image.archived} />
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      <Pager meta={media.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
