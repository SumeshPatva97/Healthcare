import "server-only";
import type { components } from "./api/schema";
import { api } from "./api/server";
import { loadCategories, publicApi, shared } from "./catalogue-public";

type Schemas = components["schemas"];
export type Ingredient = { name: string; products: { name: string; slug: string }[] };
export type Voice = Schemas["StoreReview"] & { product: { name: string; slug: string } };

/** A section without an answer stays away. It never takes the page with it. */
const orElse = <T>(value: T) => (): T => value;

/** Products as this visitor sees them, so business customers get their own prices. */
const loadProducts = async () => (await api.GET("/v1/store/products", { params: { query: { pageSize: 6, inStock: "true", sort: "newest" } } })).data?.data ?? [];
const loadChoices = async () => (await api.GET("/v1/store/product-filters")).data ?? null;
const loadArticles = shared(async () => (await publicApi.GET("/v1/store/content/articles", { params: { query: { pageSize: 3 } } })).data?.data ?? []);

const PRODUCTS_TO_READ = 6;
const MOST_INGREDIENTS = 8;

/** Ingredients exactly as they are written on the products. Nothing is added to them. */
export const loadIngredients = shared(async (): Promise<Ingredient[]> => {
  const { data } = await publicApi.GET("/v1/store/products", { params: { query: { pageSize: PRODUCTS_TO_READ, sort: "newest" } } });
  const products = await Promise.all((data?.data ?? []).map(({ slug }) => publicApi.GET("/v1/store/products/{slug}", { params: { path: { slug } } })));
  const found = new Map<string, Ingredient>();
  for (const { data: product } of products) {
    for (const { name } of product?.ingredients ?? []) {
      const key = name.trim().toLowerCase();
      const entry = found.get(key) ?? { name: name.trim(), products: [] };
      if (product) entry.products.push({ name: product.name, slug: product.slug });
      found.set(key, entry);
    }
  }
  return [...found.values()].slice(0, MOST_INGREDIENTS);
});

/** The newest approved reviews of products that have some, good or bad. */
const loadVoices = shared(async (): Promise<Voice[]> => {
  const { data } = await publicApi.GET("/v1/store/products", { params: { query: { pageSize: 24, sort: "newest" } } });
  const reviewed = (data?.data ?? []).filter(({ rating }) => rating).slice(0, 4);
  const answers = await Promise.all(reviewed.map(({ slug }) => publicApi.GET("/v1/store/products/{slug}/reviews", { params: { path: { slug }, query: { pageSize: 2 } } })));
  return answers
    .flatMap(({ data: page }, index) => (page?.data ?? []).map((review) => ({ ...review, product: { name: reviewed[index]!.name, slug: reviewed[index]!.slug } })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
});

export async function loadHome() {
  const [products, choices, categories, ingredients, voices, articles] = await Promise.all([
    loadProducts().catch(orElse([])), loadChoices().catch(orElse(null)), loadCategories().catch(orElse([])), loadIngredients().catch(orElse([])), loadVoices().catch(orElse([])), loadArticles().catch(orElse([])),
  ]);
  const counts = new Map(choices?.categories.map(({ value, count }) => [value, count]));
  return {
    products, ingredients, voices, articles,
    brands: choices?.brands ?? [],
    categories: categories.filter(({ parentId, slug }) => !parentId && counts.has(slug)).map(({ name, slug }) => ({ name, slug, count: counts.get(slug)! })),
  };
}
export type HomeData = Awaited<ReturnType<typeof loadHome>>;
