import "server-only";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/server";

export type Review = components["schemas"]["StoreReview"];
export type ReviewPage = { reviews: Review[]; page: number; pages: number; message?: string };

/** Reviews are an extra, so any failure gives null and the product page still opens. */
export async function loadReviews(slug: string, page = 1) {
  try {
    const { data } = await api.GET("/v1/store/products/{slug}/reviews", { params: { path: { slug }, query: { page } } });
    if (!data) return null;
    const { data: reviews, meta, average, spread } = data;
    return { reviews, page: meta.page, pages: Math.max(1, Math.ceil(meta.total / meta.pageSize)), total: meta.total, average, spread };
  } catch {
    return null;
  }
}

/** Null for visitors who are not logged in. */
export async function loadOwnReview(slug: string) {
  try {
    return (await api.GET("/v1/store/products/{slug}/my-review", { params: { path: { slug } } })).data ?? null;
  } catch {
    return null;
  }
}
