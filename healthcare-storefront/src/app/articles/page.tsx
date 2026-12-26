import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Art } from "@/components/art";
import { PageLinks } from "@/components/catalogue/page-links";
import { ArticleList } from "@/components/content-blocks";
import { readListing } from "@/lib/catalogue";
import { publicApi } from "@/lib/catalogue-public";
import { siteUrl } from "@/lib/catalogue-seo";

const PAGE_SIZE = 12;
const hrefFor = (page: number) => (page > 1 ? `/articles?page=${page}` : "/articles");

export async function generateMetadata({ searchParams }: PageProps<"/articles">): Promise<Metadata> {
  const { page } = readListing(await searchParams);
  return { title: page > 1 ? `Articles, page ${page}` : "Articles", description: "Articles about nutrition, supplements and everyday health.", alternates: { canonical: siteUrl(hrefFor(page)) } };
}

export default async function ArticlesPage({ searchParams }: PageProps<"/articles">) {
  const { page } = readListing(await searchParams);
  const { data, response } = await publicApi.GET("/v1/store/content/articles", { params: { query: { page, pageSize: PAGE_SIZE } } });
  if (!data) throw new Error(`The API answered with status ${response.status}`);
  const last = Math.max(1, Math.ceil(data.meta.total / PAGE_SIZE));
  if (page > last) redirect(hrefFor(last));
  return (
    <div className="space-y-8">
      <h1 className="headline text-5xl sm:text-7xl">Articles</h1>
      {data.data.length ? <ArticleList articles={data.data} heading="h2" /> : <div className="flex flex-wrap items-center gap-6"><Art name="leaves" className="w-40" /><p className="text-lg text-muted">There are no articles yet.</p></div>}
      <PageLinks page={page} last={last} hrefFor={hrefFor} />
    </div>
  );
}
