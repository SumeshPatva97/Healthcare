import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { linkButton, ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime, pageStatus } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { duplicatePage } from "./actions";
import { ContentTabs } from "./tabs";

export const metadata: Metadata = { title: "Website content" };
const KINDS = { HOME: "Home page", PAGE: "Page", POLICY: "Policy", ARTICLE: "Article" };

export default async function ContentPage({ searchParams }: PageProps<"/content">) {
  const session = await requireSession();
  const raw = await searchParams;
  const { page, q, status } = listQuery(raw, ["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"]);
  const kind = choice(raw, "kind", ["ARTICLE", "PAGE", "POLICY", "HOME"]);
  const state = status === "ARCHIVED" ? { archived: "true" as const } : { status };
  const pages = await load(api.GET("/v1/admin/pages", { params: { query: { page, q, kind, ...state } } }));
  if (!pages) return <NoAccess />;
  const mayCreate = session.permissions.includes("cms:create");
  return (
    <div className="space-y-6">
      <PageTitle action={mayCreate && <Link href="/content/new" className={linkButton}>Add a page or article</Link>}>Website content</PageTitle>
      <ContentTabs current="/content" />
      <ListFilters
        q={q} status={status} searchLabel="Search by title or address" statuses={Object.entries(pageStatus).map(([value, { label }]) => ({ value, label }))}
        more={[{ name: "kind", label: "Type", value: kind, options: Object.entries(KINDS).map(([value, label]) => ({ value, label })) }]}
      />
      <DataTable
        caption="Pages"
        rows={pages.data}
        rowKey={(row) => row.id}
        empty="No pages match."
        columns={[
          { header: "Title", cell: (row) => <Link href={`/content/${row.id}`} className={textLink}>{row.title}</Link> },
          { header: "Type", cell: (row) => KINDS[row.kind] },
          { header: "Address", cell: (row) => <span className="font-mono text-sm">{row.path}</span> },
          { header: "Status", cell: (row) => <span className="flex flex-wrap gap-2"><Badge tone={pageStatus[row.status].tone}>{pageStatus[row.status].label}</Badge>{row.hasNewerDraft && <Badge tone="warning">Newer draft</Badge>}</span> },
          { header: "Changed", cell: (row) => formatDateTime(row.updatedAt) },
          ...(mayCreate ? [{ header: "Action", cell: (row: (typeof pages.data)[number]) => <ActionForm action={duplicatePage} submitLabel="Duplicate" variant="secondary" className=""><input type="hidden" name="id" value={row.id} /></ActionForm> }] : []),
        ]}
      />
      <Pager meta={pages.meta} query={{ q, status, kind }} />
    </div>
  );
}
