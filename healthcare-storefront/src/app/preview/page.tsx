import type { Metadata } from "next";
import { ContentPage } from "@/components/content-blocks";
import { api, load } from "@/lib/api/server";

export const metadata: Metadata = { title: "Preview", robots: { index: false } };

export default async function PreviewPage({ searchParams }: PageProps<"/preview">) {
  const query = await searchParams;
  const text = (name: string) => String(query[name] ?? "");
  const page = await load(api.GET("/v1/store/content/preview", { params: { query: { page: text("page"), version: Number(text("version")), expires: Number(text("expires")), signature: text("signature") } } }));
  if (!page) return null;
  return (
    <>
      <p role="status" className="mb-8 rounded-xl border border-control bg-raised p-4 font-semibold">This is a preview. Visitors may not see this version.</p>
      <ContentPage page={page} preview />
    </>
  );
}
