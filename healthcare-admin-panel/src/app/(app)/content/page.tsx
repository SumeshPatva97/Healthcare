import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { linkButton, NoAccess, Pager, PageTitle, SearchBox, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime, pageStatus } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { ContentTabs } from "./tabs";

export const metadata: Metadata = { title: "Website content" };
const KINDS = { HOME: "Home page", PAGE: "Page", POLICY: "Policy", ARTICLE: "Article" };

export default async function ContentPage({ searchParams }: PageProps<"/content">) {
  const session = await requireSession();
  const { page, q } = listQuery(await searchParams, []);
  const pages = await load(api.GET("/v1/admin/pages", { params: { query: { page, q } } }));
  if (!pages) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle action={session.permissions.includes("cms:create") && <Link href="/content/new" className={linkButton}>Add a page or article</Link>}>Website content</PageTitle>
      <ContentTabs current="/content" />
      <SearchBox q={q} label="Search by title or address" />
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
        ]}
      />
      <Pager meta={pages.meta} query={{ q }} />
    </div>
  );
}
