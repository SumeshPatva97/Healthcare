import { dateTime, listOf, orNull, pageQuery, publicId, slug } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { Services, Transaction } from "../../lib/services.js";
import { found } from "../access/actor.js";
import { pagePath } from "../cms/pages.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { imageView, showImage } from "../media/routes.js";
import { loadPrices, type Buyer, type VariantPrice } from "../pricing/prices.js";
import { loadRatings } from "../reviews/ratings.js";
import { sellableUnits } from "../stock/stock.js";
import { countChoices, findMatches, findNext, findProducts, loadBuyerLists, type ProductSearch } from "./store-search.js";

export { searchTerms } from "./store-search.js";

const priceView = z
  .object({
    mrpPaise: z.number(),
    pricePaise: z.number(),
    beforeDiscountPaise: z.number(),
    /** Retail prices include GST. Business prices do not. */
    taxIncluded: z.boolean(),
    taxRateBasisPoints: z.number().nullable(),
    minQuantity: z.number(),
    multiple: z.number(),
    breaks: z.array(z.object({ minQuantity: z.number(), pricePaise: z.number() })),
  })
  .openapi("StorePrice");
const availability = z.enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]);
const rating = z.object({ average: z.number(), count: z.number() }).nullable();
const cardView = z
  .object({ id: publicId, name: z.string(), slug: z.string(), brand: z.string(), herbal: z.boolean(), summary: z.string().nullable(), image: orNull(imageView), netQuantity: z.string(), variantCount: z.number(), /** The only choice, or null when there are several. */ variantId: publicId.nullable(), from: priceView, availability, rating })
  .openapi("ProductCard");
const text = z.string().nullable();
const productView = z
  .object({
    id: publicId,
    name: z.string(),
    slug: z.string(),
    brand: z.object({ name: z.string(), slug: z.string() }),
    classification: z.object({ key: z.string(), name: z.string(), herbal: z.boolean() }),
    categories: z.array(z.object({ name: z.string(), slug: z.string() })),
    summary: text,
    description: text,
    images: z.array(imageView),
    details: z.object({
      usage: text, warnings: text, allergens: text, storage: text, bestBefore: text, servingSize: text, licenceNumber: text,
      manufacturerName: text, manufacturerAddress: text, marketerName: text, marketerAddress: text, countryOfOrigin: text,
    }),
    nutrients: z.array(z.object({ name: z.string(), per100: text, perServing: text })),
    ingredients: z.array(z.object({ name: z.string(), quantity: text })),
    rating,
    variants: z.array(
      z.object({
        id: publicId, sku: z.string(), name: z.string(), netQuantity: z.string(), price: priceView, availability,
        attributes: z.array(z.object({ name: z.string(), value: z.string() })),
      }),
    ),
    /** The one after it in its categories, newest first. */
    next: z.object({ name: z.string(), slug: z.string() }).nullable(),
  })
  .openapi("StoreProduct");
const categoryView = z.object({ id: publicId, name: z.string(), slug: z.string(), description: text, parentId: publicId.nullable() }).openapi("StoreCategory");

const choice = z.object({ value: z.string(), name: z.string(), count: z.number() });
const filtersView = z
  .object({ brands: z.array(choice), classifications: z.array(choice), countries: z.array(choice), categories: z.array(choice), inStock: z.number() })
  .openapi("ProductFilters");
const filterQuery = {
  category: slug.optional(),
  brand: slug.optional(),
  classification: z.string().max(40).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  inStock: z.enum(["true", "false"]).optional(),
};

const showPrice = ({ breaks, ...price }: VariantPrice) => {
  // The price for the smallest quantity this buyer can order.
  const first = breaks.findLast(({ minQuantity }) => minQuantity <= price.minQuantity) ?? breaks[0]!;
  return { ...price, pricePaise: first.pricePaise, beforeDiscountPaise: first.beforeDiscountPaise, breaks };
};
const showAvailability = (units: number, low: number) => (units <= 0 ? ("OUT_OF_STOCK" as const) : units <= low ? ("LOW_STOCK" as const) : ("IN_STOCK" as const));

const liveVariants = { where: { archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }] } satisfies Prisma.Product$variantsArgs;
const cardFields = {
  id: true, publicId: true, name: true, slug: true, brandName: true, summary: true,
  regulatoryClass: { select: { herbal: true } },
  media: { select: { asset: true }, orderBy: { position: "asc" }, take: 1 },
  variants: { ...liveVariants, select: { id: true, publicId: true, netQuantity: true, lowStockLevel: true } },
} satisfies Prisma.ProductSelect;

/** Products as cards, in the order of the IDs, with prices for this buyer. */
export async function loadCards(tx: Transaction, buyer: Buyer, ids: bigint[]) {
  const products = await tx.product.findMany({ where: { id: { in: ids }, status: "PUBLISHED" }, select: cardFields });
  const variantIds = products.flatMap(({ variants }) => variants.map(({ id }) => id));
  const [prices, units, ratings] = await Promise.all([loadPrices(tx, buyer, variantIds), sellableUnits(tx, variantIds), loadRatings(tx, ids)]);
  const byId = new Map(products.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    const offers = (row?.variants ?? []).flatMap((variant) => {
      const price = prices.get(variant.id);
      return price ? [{ variant, price: showPrice(price), state: showAvailability(units.get(variant.id) ?? 0, variant.lowStockLevel) }] : [];
    });
    const [cheapest] = offers.toSorted((a, b) => a.price.pricePaise - b.price.pricePaise);
    if (!row || !cheapest) return [];
    return [{
      id: row.publicId, name: row.name, slug: row.slug, brand: row.brandName, herbal: row.regulatoryClass.herbal, summary: row.summary,
      image: row.media[0] ? showImage(row.media[0].asset) : null, netQuantity: cheapest.variant.netQuantity, variantCount: offers.length, variantId: offers.length === 1 ? cheapest.variant.publicId : null, from: cheapest.price,
      availability: (["IN_STOCK", "LOW_STOCK"] as const).find((state) => offers.some((offer) => offer.state === state)) ?? ("OUT_OF_STOCK" as const),
      rating: ratings.get(id) ?? null,
    }];
  });
}

export function storeCatalogueRoutes({ db, config }: Services): RouteDefinition[] {
  const access = { kind: "visitor" } as const;

  /** A category with everything below it. */
  async function categoryTree(slugValue: string): Promise<bigint[]> {
    const rows = await db.category.findMany({ where: { archivedAt: null }, select: { id: true, slug: true, parentId: true } });
    const start = found(rows.find((row) => row.slug === slugValue), "category");
    const ids = [start.id];
    for (let index = 0; index < ids.length; index++) ids.push(...rows.filter(({ parentId }) => parentId === ids[index]).map(({ id }) => id));
    return ids;
  }

  const buyerOf = (customer: CustomerPrincipal | null) => ({ business: customer?.business ?? null });

  type Filters = z.output<z.ZodObject<typeof filterQuery>> & { q?: string | undefined; ids?: string[] | undefined };
  async function searchOf(buyer: Buyer, { q, ids, category, inStock, ...rest }: Filters): Promise<ProductSearch> {
    const [lists, categoryIds, found, picked] = await Promise.all([
      loadBuyerLists(db, buyer),
      category ? categoryTree(category) : undefined,
      q ? findMatches(db, q) : undefined,
      ids && db.product.findMany({ where: { publicId: { in: ids } }, select: { id: true, publicId: true } }),
    ]);
    const chosen = picked && ids?.flatMap((id) => picked.find(({ publicId: own }) => own === id)?.id ?? []);
    return { ...rest, lists, categoryIds, matches: found && chosen ? found.filter((id) => chosen.includes(id)) : (found ?? chosen), inStock: inStock === "true" };
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/categories",
      summary: "Categories shown in the store",
      access: { kind: "public" },
      remember: true,
      responses: { 200: { description: "In the order they are shown", schema: z.object({ data: z.array(categoryView) }) } },
      async handler() {
        const rows = await db.category.findMany({ where: { archivedAt: null }, include: { parent: { select: { publicId: true } } }, orderBy: [{ position: "asc" }, { name: "asc" }] });
        return { data: rows.map((row) => ({ id: row.publicId, name: row.name, slug: row.slug, description: row.description, parentId: row.parent?.publicId ?? null })) };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/products",
      summary: "Products on sale, with prices for the person asking",
      access,
      remember: true,
      query: z.object({
        ...pageQuery,
        ...filterQuery,
        /** Comma-separated product IDs, for a hand-picked section. */
        ids: z.string().transform((value) => value.split(",")).pipe(z.array(publicId).max(24)).optional(),
        sort: z.enum(["relevance", "newest", "name", "price", "-price"]).default("relevance"),
      }),
      responses: { 200: { description: "Products", schema: listOf(cardView) } },
      async handler({ customer, query }) {
        const { page, pageSize } = query;
        const buyer = buyerOf(customer);
        const { ids, total } = await findProducts(db, await searchOf(buyer, query), query);
        return { data: await loadCards(db, buyer, ids), meta: { page, pageSize, total } };
      },
    }),
    // Not below /products/, where a product with the same address would hide it.
    defineRoute({
      method: "get",
      path: "/v1/store/product-filters",
      summary: "Filter choices among the matching products, with counts",
      access,
      remember: true,
      query: z.object({ q: pageQuery.q, ...filterQuery }),
      responses: { 200: { description: "Each count keeps the other filters", schema: filtersView } },
      handler: async ({ customer, query }) => countChoices(db, await searchOf(buyerOf(customer), query)),
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/products/{slug}",
      summary: "One product on sale, with prices for the person asking",
      access,
      remember: true,
      params: z.object({ slug }),
      responses: { 200: { description: "The product", schema: productView } },
      async handler({ customer, params }) {
        const row = found(
          await db.product.findFirst({
            where: { slug: params.slug, status: "PUBLISHED" },
            include: {
              brand: true, regulatoryClass: true, compliance: true, variants: { ...liveVariants, include: { attributeValues: { include: { value: { include: { attribute: true } } } } } },
              categories: { where: { category: { archivedAt: null } }, include: { category: true } },
              media: { include: { asset: true }, orderBy: { position: "asc" } },
              nutrients: { orderBy: { position: "asc" } },
              ingredients: { orderBy: { position: "asc" } },
            },
          }),
          "product",
        );
        const variantIds = row.variants.map(({ id }) => id);
        const buyer = buyerOf(customer);
        const [prices, units, ratings, next] = await Promise.all([loadPrices(db, buyer, variantIds), sellableUnits(db, variantIds), loadRatings(db, [row.id]), loadBuyerLists(db, buyer).then((lists) => findNext(db, lists, row))]);
        const variants = row.variants.flatMap((variant) => {
          const price = prices.get(variant.id);
          if (!price) return [];
          return [{
            ...variant, id: variant.publicId, price: showPrice(price), availability: showAvailability(units.get(variant.id) ?? 0, variant.lowStockLevel),
            attributes: variant.attributeValues.map(({ value }) => ({ name: value.attribute.name, value: value.value })),
          }];
        });
        found(variants[0], "product");
        return {
          ...row, id: row.publicId, classification: row.regulatoryClass, categories: row.categories.map(({ category }) => category),
          images: row.media.map(({ asset }) => showImage(asset)), details: row.compliance, rating: ratings.get(row.id) ?? null, variants, next,
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/sitemap",
      summary: "Every public address, for search engines",
      access: { kind: "public" },
      remember: true,
      responses: { 200: { description: "Addresses on the website and when each last changed", schema: z.object({ data: z.array(z.object({ path: z.string(), changedAt: dateTime })) }) } },
      async handler() {
        const [products, categories, pages] = await Promise.all([
          // One sitemap file holds at most 50,000 addresses.
          db.product.findMany({ where: { status: "PUBLISHED", variants: { some: { archivedAt: null, prices: { some: { priceList: { defaultFor: "RETAIL" } } } } } }, select: { slug: true, updatedAt: true }, orderBy: { id: "desc" }, take: 40_000 }),
          db.category.findMany({ where: { archivedAt: null }, select: { slug: true, updatedAt: true } }),
          // Pages that search engines should skip are left out.
          db.page.findMany({ where: { archivedAt: null, publishedVersion: { noindex: false } }, select: { kind: true, slug: true, updatedAt: true, publishedVersion: { select: { canonical: true } } }, take: 8000 }),
        ]);
        const rows = [
          // So are copies of a page elsewhere.
          ...pages.map((row) => ({ path: pagePath(row), row })).filter(({ path, row }) => [undefined, null, path, `${config.storefrontOrigin}${path}`].includes(row.publishedVersion?.canonical)),
          ...categories.map((row) => ({ path: `/categories/${row.slug}`, row })),
          ...products.map((row) => ({ path: `/products/${row.slug}`, row })),
        ];
        return { data: rows.map(({ path, row }) => ({ path, changedAt: row.updatedAt.toISOString() })) };
      },
    }),
  ];
}
