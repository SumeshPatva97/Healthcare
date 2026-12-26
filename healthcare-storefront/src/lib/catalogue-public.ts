import "server-only";
import createClient from "openapi-fetch";
import type { paths } from "./api/schema";
import { API_URL } from "./api/server";

/** Asks the API as a stranger: no cookies are sent, so the answer can never belong to one customer. */
export const publicApi = createClient<paths>({ baseUrl: API_URL, cache: "no-store" });

const KEEP_MS = 30_000;

/**
 * Shares one answer between all visitors for 30 seconds. Use it only with publicApi and never for prices.
 * The cache of Next.js would show an old answer once more after its time is up, however long ago that was.
 */
export function shared<T>(load: () => Promise<T>): () => Promise<T> {
  let kept: { until: number; value: Promise<T> } | undefined;
  return () => {
    if (kept && kept.until > Date.now()) return kept.value;
    const entry = { until: Date.now() + KEEP_MS, value: load() };
    kept = entry;
    // A failure is not kept.
    entry.value.catch(() => {
      if (kept === entry) kept = undefined;
    });
    return entry.value;
  };
}

const answer = async <T>(request: Promise<{ data?: T; response: Response }>): Promise<T> => {
  const { data, response } = await request;
  if (data === undefined) throw new Error(`The API answered with status ${response.status}`);
  return data;
};

export const loadPublicLayout = shared(() => answer(publicApi.GET("/v1/store/content/layout")));
export const loadCategories = shared(async () => (await answer(publicApi.GET("/v1/store/categories"))).data);
/** Every brand with products on sale. */
export const loadBrands = shared(async () => (await answer(publicApi.GET("/v1/store/product-filters"))).brands);
export const loadSitemap = shared(async () => (await answer(publicApi.GET("/v1/store/sitemap"))).data);
