"use server";

import { api } from "@/lib/api/server";
import type { Product } from "@/lib/catalogue";

/** One product as this visitor sees it, for the quick look. */
export async function peekProduct(slug: string): Promise<Product | null> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,220}$/.test(slug)) return null;
  try {
    return (await api.GET("/v1/store/products/{slug}", { params: { path: { slug } } })).data ?? null;
  } catch {
    return null;
  }
}
