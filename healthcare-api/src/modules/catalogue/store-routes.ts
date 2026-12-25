import { listOf, orNull, pageOf, pageQuery, publicId, slug } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { Services, Transaction } from "../../lib/services.js";
import { found } from "../access/actor.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { imageView, showImage } from "../media/routes.js";
import { loadPrices, type VariantPrice } from "../pricing/prices.js";
import { sellableUnits } from "../stock/stock.js";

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
const cardView = z
  .object({ id: publicId, name: z.string(), slug: z.string(), brand: z.string(), herbal: z.boolean(), summary: z.string().nullable(), image: orNull(imageView), variantCount: z.number(), from: priceView, availability })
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
    variants: z.array(
      z.object({
        id: publicId, sku: z.string(), name: z.string(), netQuantity: z.string(), price: priceView, availability,
        attributes: z.array(z.object({ name: z.string(), value: z.string() })),
      }),
    ),
  })
  .openapi("StoreProduct");
const categoryView = z.object({ id: publicId, name: z.string(), slug: z.string(), parentId: publicId.nullable() }).openapi("StoreCategory");

const showPrice = ({ breaks, ...price }: VariantPrice) => {
  // The price for the smallest quantity this buyer can order.
  const first = breaks.findLast(({ minQuantity }) => minQuantity <= price.minQuantity) ?? breaks[0]!;
  return { ...price, pricePaise: first.pricePaise, beforeDiscountPaise: first.beforeDiscountPaise, breaks };
};
const showAvailability = (units: number, low: number) => (units <= 0 ? ("OUT_OF_STOCK" as const) : units <= low ? ("LOW_STOCK" as const) : ("IN_STOCK" as const));

const liveVariants = {
  where: { archivedAt: null },
  orderBy: [{ position: "asc" }, { id: "asc" }],
  include: { attributeValues: { include: { value: { include: { attribute: true } } } } },
} satisfies Prisma.Product$variantsArgs;
const cardInclude = { regulatoryClass: true, media: { include: { asset: true }, orderBy: { position: "asc" }, take: 1 }, variants: liveVariants } satisfies Prisma.ProductInclude;

/** Words MySQL leaves out of its search index. Asking for one of them would find nothing. */
const IGNORED = new Set("a about an are as at be by com de en for from how i in is it la of on or that the this to was what when where who will with und www".split(" "));

/** Every word must match, and the last letters may be missing. */
export function searchTerms(value: string): string {
  const words = value.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.filter((word) => word.length >= 3 && !IGNORED.has(word)).slice(0, 8).map((word) => `+${word}*`).join(" ");
}

async function searchProducts(tx: Transaction, q: string): Promise<bigint[]> {
  const terms = searchTerms(q);
  const rows = terms
    ? await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM products WHERE status = 'PUBLISHED' AND MATCH(name, brand_name, search_keywords) AGAINST (${terms} IN BOOLEAN MODE)
        ORDER BY MATCH(name, brand_name, search_keywords) AGAINST (${terms} IN BOOLEAN MODE) DESC, id LIMIT 500`
    : await tx.product.findMany({ where: { status: "PUBLISHED", name: { contains: q } }, select: { id: true }, take: 500 });
  return rows.map(({ id }) => BigInt(id));
}

export function storeCatalogueRoutes({ db }: Services): RouteDefinition[] {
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

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/categories",
      summary: "Categories shown in the store",
      access: { kind: "public" },
      responses: { 200: { description: "In the order they are shown", schema: z.object({ data: z.array(categoryView) }) } },
      async handler() {
        const rows = await db.category.findMany({ where: { archivedAt: null }, include: { parent: { select: { publicId: true } } }, orderBy: [{ position: "asc" }, { name: "asc" }] });
        return { data: rows.map((row) => ({ id: row.publicId, name: row.name, slug: row.slug, parentId: row.parent?.publicId ?? null })) };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/products",
      summary: "Products on sale, with prices for the person asking",
      access,
      query: z.object({
        ...pageQuery,
        category: slug.optional(),
        brand: slug.optional(),
        classification: z.string().max(40).optional(),
        country: z.string().regex(/^[A-Z]{2}$/).optional(),
        /** Comma-separated product IDs, for a hand-picked section. */
        ids: z.string().transform((value) => value.split(",")).pipe(z.array(publicId).max(24)).optional(),
        sort: z.enum(["relevance", "newest", "name"]).default("relevance"),
      }),
      responses: { 200: { description: "Products", schema: listOf(cardView) } },
      async handler({ customer, query }) {
        const { q, category, brand, classification, country, ids, sort, page, pageSize } = query;
        const matches = q ? await searchProducts(db, q) : null;
        const priced: Prisma.ProductVariantWhereInput = { archivedAt: null, prices: { some: { priceList: { defaultFor: "RETAIL" } } } };
        const where: Prisma.ProductWhereInput = {
          status: "PUBLISHED",
          variants: { some: priced },
          ...(matches && { id: { in: matches } }),
          ...(ids && { publicId: { in: ids } }),
          ...(category && { categories: { some: { categoryId: { in: await categoryTree(category) } } } }),
          ...(brand && { brand: { slug: brand } }),
          ...(classification && { regulatoryClass: { key: classification } }),
          ...(country && { compliance: { countryOfOrigin: country } }),
        };
        const orderBy: Prisma.ProductOrderByWithRelationInput[] = sort === "name" ? [{ name: "asc" }, { id: "asc" }] : [{ publishedAt: "desc" }, { id: "desc" }];
        const total = await db.product.count({ where });
        let rows;
        if (sort === "relevance" && (matches || ids)) {
          // The order of the search, or of the hand-picked list, is kept.
          const all = await db.product.findMany({ where, select: { id: true, publicId: true } });
          const place = new Map(matches ? matches.map((id, index) => [String(id), index]) : ids!.map((id, index) => [id, index]));
          const at = (row: { id: bigint; publicId: string }) => place.get(matches ? String(row.id) : row.publicId) ?? 0;
          const wanted = all.sort((a, b) => at(a) - at(b)).slice((page - 1) * pageSize, page * pageSize).map(({ id }) => id);
          const found = await db.product.findMany({ where: { id: { in: wanted } }, include: cardInclude });
          rows = wanted.flatMap((id) => found.filter((row) => row.id === id));
        } else rows = await db.product.findMany({ where, include: cardInclude, orderBy, ...pageOf(query) });

        const variantIds = rows.flatMap(({ variants }) => variants.map(({ id }) => id));
        const [prices, units] = await Promise.all([loadPrices(db, buyerOf(customer), variantIds), sellableUnits(db, variantIds)]);
        return {
          data: rows.flatMap((row) => {
            const offers = row.variants.flatMap((variant) => {
              const price = prices.get(variant.id);
              return price ? [{ variant, price: showPrice(price) }] : [];
            });
            const cheapest = offers.reduce<(typeof offers)[number] | null>((best, offer) => (!best || offer.price.pricePaise < best.price.pricePaise ? offer : best), null);
            if (!cheapest) return [];
            const states = offers.map(({ variant }) => showAvailability(units.get(variant.id) ?? 0, variant.lowStockLevel));
            return [{
              id: row.publicId, name: row.name, slug: row.slug, brand: row.brandName, herbal: row.regulatoryClass.herbal, summary: row.summary,
              image: row.media[0] ? showImage(row.media[0].asset) : null, variantCount: offers.length, from: cheapest.price,
              availability: states.includes("IN_STOCK") ? ("IN_STOCK" as const) : states.includes("LOW_STOCK") ? ("LOW_STOCK" as const) : ("OUT_OF_STOCK" as const),
            }];
          }),
          meta: { page, pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/products/{slug}",
      summary: "One product on sale, with prices for the person asking",
      access,
      params: z.object({ slug }),
      responses: { 200: { description: "The product", schema: productView } },
      async handler({ customer, params }) {
        const row = found(
          await db.product.findFirst({
            where: { slug: params.slug, status: "PUBLISHED" },
            include: {
              brand: true, regulatoryClass: true, compliance: true, variants: liveVariants,
              categories: { where: { category: { archivedAt: null } }, include: { category: true } },
              media: { include: { asset: true }, orderBy: { position: "asc" } },
              nutrients: { orderBy: { position: "asc" } },
              ingredients: { orderBy: { position: "asc" } },
            },
          }),
          "product",
        );
        const variantIds = row.variants.map(({ id }) => id);
        const [prices, units] = await Promise.all([loadPrices(db, buyerOf(customer), variantIds), sellableUnits(db, variantIds)]);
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
          images: row.media.map(({ asset }) => showImage(asset)), details: row.compliance, variants,
        };
      },
    }),
  ];
}
