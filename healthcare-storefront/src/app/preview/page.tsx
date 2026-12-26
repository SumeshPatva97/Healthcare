import type { Metadata } from "next";
import { ContentPage } from "@/components/content-blocks";
import { Home } from "@/components/immersive/home";
import { LivePreview } from "@/components/live-preview";
import { api, load } from "@/lib/api/server";
import { loadHome } from "@/lib/home-data";

export const metadata: Metadata = { title: "Preview", robots: { index: false } };

export default async function PreviewPage({ searchParams }: PageProps<"/preview">) {
  const query = await searchParams;
  const text = (name: string) => String(query[name] ?? "");
  const draft = text("draft");
  const page = await load(
    draft
      ? api.GET("/v1/store/content/draft-preview", { params: { query: { draft } } })
      : api.GET("/v1/store/content/preview", { params: { query: { page: text("page"), version: Number(text("version")), expires: Number(text("expires")), signature: text("signature") } } }),
  );
  if (!page) return null;
  return (
    <>
      {draft ? <LivePreview adminOrigin={process.env.ADMIN_ORIGIN ?? ""} /> : <p role="status" className="mb-8 rounded-xl border border-control bg-raised p-4 font-semibold">This is a preview. Visitors may not see this version.</p>}
      {page.kind === "HOME" ? <Home page={page} data={await loadHome()} preview /> : <ContentPage page={page} preview />}
    </>
  );
}
