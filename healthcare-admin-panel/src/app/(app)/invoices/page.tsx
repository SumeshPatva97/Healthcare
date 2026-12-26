import type { Metadata } from "next";
import { DocumentList } from "@/components/document-list";
import { NoAccess } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { day, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Invoices" };

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const session = await requireSession();
  const raw = await searchParams;
  const { page, q } = listQuery(raw, []);
  const period = { from: day(raw, "from"), to: day(raw, "to") };
  const list = await load(api.GET("/v1/admin/invoices", { params: { query: { page, q, ...period } } }));
  return list ? <DocumentList kind="INVOICES" q={q} period={period} list={list} session={session} /> : <NoAccess />;
}
