import type { components } from "./api/schema";

type Schemas = components["schemas"];
export type ProductCardData = Schemas["ProductCard"];
export type Product = Schemas["StoreProduct"];
export type Variant = Product["variants"][number];
export type StorePrice = Schemas["StorePrice"];
export type Category = Schemas["StoreCategory"];
export type Choices = Schemas["ProductFilters"];

const SEARCH_SORT = { relevance: "Best match" };
const SORTS = { newest: "Newest first", name: "Name, A to Z", price: "Price, low to high", "-price": "Price, high to low" };
export type Sort = keyof typeof SEARCH_SORT | keyof typeof SORTS;
/** "Best match" only makes sense for a search. */
export const sortLabels = (searching: boolean): Partial<Record<Sort, string>> => (searching ? { ...SEARCH_SORT, ...SORTS } : SORTS);

export type Listing = { q?: string; brand?: string; classification?: string; country?: string; inStock?: "true"; sort: Sort; page: number };
type SearchParams = Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Reads the filters from the web address. Anything that cannot be right is left out, so an old or edited link still opens. */
export function readListing(params: SearchParams): Listing {
  const read = (name: string, pattern: RegExp, max: number) => {
    const value = [params[name]].flat()[0]?.trim().slice(0, max);
    return value && pattern.test(value) ? value : undefined;
  };
  const q = read("q", /./, 100);
  const sort = read("sort", /./, 20);
  return {
    q,
    brand: read("brand", SLUG, 160),
    classification: read("classification", /^[a-z0-9_-]+$/, 40),
    country: read("country", /^[A-Z]{2}$/, 10),
    inStock: read("inStock", /^true$/, 10) as "true" | undefined,
    sort: sort && Object.hasOwn(sortLabels(Boolean(q)), sort) ? (sort as Sort) : defaultSort(q),
    page: Math.min(Number(read("page", /^[1-9]\d*$/, 6) ?? 1), 10_000),
  };
}
const defaultSort = (q?: string): Sort => (q ? "relevance" : "newest");

/** The address of a listing. Usual values are left out to keep it short. */
export function listingHref(path: string, { page, sort, ...filters }: Listing): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  if (sort !== defaultSort(filters.q)) query.set("sort", sort);
  if (page > 1) query.set("page", String(page));
  return query.size ? `${path}?${query}` : path;
}

export const countFilters = ({ brand, classification, country, inStock }: Listing) => [brand, classification, country, inStock].filter(Boolean).length;

/** Page numbers to show: the first, the last and those around the current one. Null is a gap. */
export function pageNumbers(current: number, last: number): (number | null)[] {
  const shown = [...new Set([1, current - 1, current, current + 1, last])].filter((page) => page >= 1 && page <= last).sort((a, b) => a - b);
  return shown.flatMap((page, index) => (index && page - shown[index - 1]! > 1 ? [null, page] : [page]));
}

/** A category and those above it, from the top down. */
export function categoryTrail(categories: Category[], slug: string): Category[] {
  const trail: Category[] = [];
  for (let row = categories.find((item) => item.slug === slug); row && !trail.includes(row); row = categories.find(({ id }) => id === row?.parentId)) trail.unshift(row);
  return trail;
}

export const AVAILABILITY = {
  IN_STOCK: { label: "In stock", tone: "success" },
  LOW_STOCK: { label: "Only a few left", tone: "warning" },
  OUT_OF_STOCK: { label: "Out of stock", tone: "danger" },
} as const;

/** The variant in the web address, or else the first one that can be bought. */
export const chooseVariant = (variants: Variant[], wanted: unknown) =>
  variants.find(({ sku, id }) => sku === wanted || id === wanted) ?? variants.find(({ availability }) => availability !== "OUT_OF_STOCK") ?? variants[0];

/** Quantity prices from the smallest order upwards. */
export const usefulBreaks = ({ breaks, minQuantity }: StorePrice) =>
  breaks
    .filter((_, index) => (breaks[index + 1]?.minQuantity ?? Infinity) > minQuantity)
    .map((row) => ({ ...row, minQuantity: Math.max(row.minQuantity, minQuantity) }));

/** The tabs above a list: the categories below this one, or else those beside it. */
export function categoryTabs(categories: Category[], category?: Category): { all: string; items: Category[] } {
  const inside = (parent: Category | null | undefined) => categories.filter(({ parentId }) => parentId === (parent?.id ?? null));
  const children = inside(category);
  const top = category && !children.length ? categories.find(({ id }) => id === category.parentId) : category;
  return { all: top ? `/categories/${top.slug}` : "/products", items: inside(top) };
}

const countries = new Intl.DisplayNames(["en-IN"], { type: "region", fallback: "code" });
export function countryName(code: string): string {
  try {
    return countries.of(code) ?? code;
  } catch {
    return code;
  }
}
