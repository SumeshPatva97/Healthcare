import "server-only";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cache } from "react";
import type { components } from "./api/schema";
import { api } from "./api/server";
import { loadPublicLayout } from "./catalogue-public";
import { siteUrl } from "./catalogue-seo";

export type PageContent = components["schemas"]["PageContent"];
export type SiteLayout = components["schemas"]["SiteLayout"];

const EMPTY: SiteLayout = { header: [], footer: [], banners: [], popup: null };

/** Menus and the popup are extras, so the website still opens when they cannot be loaded. */
export const loadLayout = cache(async (): Promise<SiteLayout> => {
  try {
    return await loadPublicLayout();
  } catch {
    return EMPTY;
  }
});

/** The published page with this address, or null when there is none. */
export const findPage = cache(async (slug: string): Promise<PageContent | null> => {
  const { data, response } = await api.GET("/v1/store/content/pages/{slug}", { params: { path: { slug } } });
  if (data) return data;
  if (response.status === 404 || response.status === 400) return null;
  throw new Error(`The API answered with status ${response.status}`);
});

/** The page at this exact address. Old addresses lead to the new one. */
export async function pageAt(path: string): Promise<PageContent> {
  const page = await findPage(path.split("/").at(-1) ?? "");
  return page?.path === path ? page : leaveFor(path);
}

/** For an address with nothing on it: follows a redirect written in the admin panel, or says the page does not exist. */
export async function leaveFor(path: string): Promise<never> {
  const { data } = await api.GET("/v1/store/content/redirect", { params: { query: { path } } });
  if (data?.permanent) permanentRedirect(data.toPath);
  if (data) redirect(data.toPath);
  notFound();
}

export function pageMetadata(page: PageContent) {
  const picture = page.seoImage ?? page.cover;
  const about = { title: page.seoTitle ?? page.title, description: page.seoDescription ?? page.excerpt ?? undefined };
  const address = siteUrl(page.canonical ?? page.path);
  return {
    ...about,
    alternates: { canonical: address },
    ...(page.noindex && { robots: { index: false } }),
    openGraph: {
      ...about,
      siteName: "Healtheasy",
      url: address,
      ...(page.kind === "ARTICLE" ? { type: "article" as const, publishedTime: page.publishedAt ?? undefined } : { type: "website" as const }),
      ...(picture && { images: [{ url: siteUrl(picture.url), width: picture.width, height: picture.height, alt: picture.alt }] }),
    },
    twitter: { card: picture ? ("summary_large_image" as const) : ("summary" as const) },
  };
}
