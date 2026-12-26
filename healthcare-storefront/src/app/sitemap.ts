import type { MetadataRoute } from "next";
import { loadSitemap } from "@/lib/catalogue-public";
import { siteUrl } from "@/lib/catalogue-seo";

// Built when asked for, so the build does not need the API and new pages appear at once.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const rows = await loadSitemap();
  return [...["/products", "/articles"].map((path) => ({ url: siteUrl(path) })), ...rows.map(({ path, changedAt }) => ({ url: siteUrl(path), lastModified: changedAt }))];
}
