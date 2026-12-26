import { Prisma } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import type { Transaction } from "../../lib/services.js";
import { taxRateOn, type Buyer } from "../pricing/prices.js";

/** Words MySQL leaves out of its search index. Asking for one of them would find nothing. */
const IGNORED = new Set("a about an are as at be by com de en for from how i in is it la of on or that the this to was what when where who will with und www".split(" "));

/** Every word must match, and the last letters may be missing. */
export function searchTerms(value: string): string {
  const words = value.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.filter((word) => word.length >= 3 && !IGNORED.has(word)).slice(0, 8).map((word) => `+${word}*`).join(" ");
}

/** The price lists this buyer's prices come from. Zero means none, because IDs start at one. */
export type BuyerLists = { business: boolean; own: bigint; wholesale: bigint; retail: bigint };

export async function loadBuyerLists(tx: Transaction, { business }: Buyer): Promise<BuyerLists> {
  const [defaults, organisation] = await Promise.all([
    tx.priceList.findMany({ where: { defaultFor: { not: null } }, select: { id: true, defaultFor: true } }),
    business && tx.organisation.findUnique({ where: { id: business.id }, select: { priceListId: true } }),
  ]);
  const listFor = (kind: "RETAIL" | "WHOLESALE") => defaults.find(({ defaultFor }) => defaultFor === kind)?.id ?? 0n;
  return { business: business !== null, own: organisation?.priceListId ?? 0n, wholesale: business ? listFor("WHOLESALE") : 0n, retail: listFor("RETAIL") };
}

const { sql, join } = Prisma;
type IdRow = { id: bigint | number };
const idsOf = (rows: IdRow[]) => rows.map(({ id }) => BigInt(id));

const MOST_MATCHES = 1000;

/**
 * Products that match the words, best first. This runs on its own, because together with the other
 * conditions MySQL sometimes works out the match for every product, which takes seconds.
 */
export async function findMatches(tx: Transaction, q: string): Promise<bigint[]> {
  const terms = searchTerms(q);
  const matching = sql`MATCH(name, brand_name, search_keywords) AGAINST (${terms} IN BOOLEAN MODE)`;
  return idsOf(
    terms
      ? await tx.$queryRaw<IdRow[]>`SELECT id FROM products WHERE status = 'PUBLISHED' AND ${matching} ORDER BY ${matching} DESC, id LIMIT ${MOST_MATCHES}`
      : // Percent signs and underscores would otherwise stand for any letters.
        await tx.product.findMany({ where: { status: "PUBLISHED", name: { contains: q.replaceAll(/[\\%_]/g, "\\$&") } }, select: { id: true }, orderBy: { id: "asc" }, take: MOST_MATCHES }),
  );
}

export type ProductSearch = {
  lists: BuyerLists;
  /** The only products to look at, best first: search matches or a hand-picked list. */
  matches?: bigint[] | undefined;
  /** The chosen category and everything below it. */
  categoryIds?: bigint[] | undefined;
  brand?: string | undefined;
  classification?: string | undefined;
  country?: string | undefined;
  inStock?: boolean | undefined;
};
type FilterName = "categoryIds" | "brand" | "classification" | "country" | "inStock";
export type ProductSort = "relevance" | "newest" | "name" | "price" | "-price";

const onLists = ({ own, wholesale, retail }: BuyerLists) => sql`i.price_list_id IN (${own}, ${wholesale}, ${retail})`;
/** Has a variant this buyer can see a price for, which may also need free stock. */
const hasOffer = (lists: BuyerLists, stock = Prisma.empty) => sql`EXISTS (
  SELECT 1 FROM product_variants v JOIN price_list_items i ON i.variant_id = v.id
  WHERE v.product_id = p.id AND v.archived_at IS NULL AND ${onLists(lists)} ${stock})`;
const freeStock = () => sql`AND EXISTS (
  SELECT 1 FROM batches b JOIN stock_levels l ON l.batch_id = b.id
  WHERE b.variant_id = v.id AND b.status = 'ACTIVE' AND b.sell_until >= ${toDay(indiaDate())} AND l.on_hand > l.reserved)`;

const published = ({ matches }: ProductSearch) => (matches ? sql`p.status = 'PUBLISHED' AND ${matches.length ? sql`p.id IN (${join(matches)})` : sql`FALSE`}` : sql`p.status = 'PUBLISHED'`);
/** Products (p) that this buyer can find, before any filter is chosen. */
const onSale = (search: ProductSearch) => sql`${published(search)} AND ${hasOffer(search.lists)}`;

/** The chosen filters. Lists and counts both use this, so they always agree. */
function chosen(search: ProductSearch, without?: FilterName): Prisma.Sql {
  const used: ProductSearch = without ? { ...search, [without]: undefined } : search;
  const { lists, categoryIds, brand, classification, country, inStock } = used;
  const rules = [sql`TRUE`];
  if (categoryIds) rules.push(sql`EXISTS (SELECT 1 FROM product_categories pc WHERE pc.product_id = p.id AND pc.category_id IN (${join(categoryIds)}))`);
  if (brand) rules.push(sql`p.brand_id = (SELECT id FROM brands WHERE slug = ${brand})`);
  if (classification) rules.push(sql`p.class_id = (SELECT id FROM regulatory_classes WHERE \`key\` = ${classification})`);
  if (country) rules.push(sql`EXISTS (SELECT 1 FROM product_compliance o WHERE o.product_id = p.id AND o.country_of_origin = ${country})`);
  if (inStock) rules.push(hasOffer(lists, freeStock()));
  return join(rules, " AND ");
}

/**
 * Orders products by the lowest price this buyer pays. It follows the same rules as loadPrices, which stays the
 * only source of prices that are shown. It runs in the database because working out every price in the store
 * for each request would be too slow. A test compares the two.
 */
function idsByPrice(tx: Transaction, search: ProductSearch, descending: boolean, limit: Prisma.Sql) {
  const { lists } = search;
  const now = new Date();
  const today = toDay(indiaDate(now));
  const onList = (list: bigint) => sql`MIN(CASE WHEN i.price_list_id = ${list} THEN i.price_paise END)`;
  const price = lists.business
    ? sql`COALESCE(${onList(lists.own)}, ${onList(lists.wholesale)}, ROUND(${onList(lists.retail)} * 10000 / (10000 + COALESCE(${taxRateOn(today)}, 0))))`
    : onList(lists.retail);
  return tx.$queryRaw<IdRow[]>`
    WITH RECURSIVE above (category_id, ancestor_id) AS (
      SELECT id, id FROM categories UNION SELECT a.category_id, c.parent_id FROM above a JOIN categories c ON c.id = a.ancestor_id WHERE c.parent_id IS NOT NULL
    ), variant_prices AS (
      SELECT p.id, p.brand_id, CAST(${price} AS SIGNED) AS price
      FROM products p
      JOIN product_variants v ON v.product_id = p.id AND v.archived_at IS NULL
      JOIN price_list_items i ON i.variant_id = v.id AND ${onLists(lists)} AND i.min_quantity <= ${lists.business ? sql`v.wholesale_min_quantity` : 1}
      WHERE ${published(search)} AND ${chosen(search)}
      GROUP BY p.id, v.id
    ), lowest AS (SELECT id, brand_id, MIN(price) AS price FROM variant_prices GROUP BY id, brand_id)
    SELECT w.id, MIN(LEAST(w.price, COALESCE(GREATEST(1, w.price - IF(d.kind = 'PERCENT', FLOOR(w.price * d.value / 10000), CAST(d.value AS SIGNED))), w.price))) AS price
    FROM lowest w LEFT JOIN discounts d
      ON d.audience IN ('ALL', ${lists.business ? "BUSINESS" : "RETAIL"}) AND d.starts_at <= ${now} AND (d.ends_at IS NULL OR d.ends_at > ${now})
      AND (d.product_id IS NULL OR d.product_id = w.id) AND (d.brand_id IS NULL OR d.brand_id = w.brand_id)
      AND (d.category_id IS NULL OR EXISTS (
        SELECT 1 FROM product_categories pc JOIN above a ON a.category_id = pc.category_id WHERE pc.product_id = w.id AND a.ancestor_id = d.category_id))
    GROUP BY w.id ORDER BY price ${descending ? sql`DESC` : sql`ASC`}, w.id ${limit}`;
}

/** One page of product IDs in order, and how many match in total. */
export async function findProducts(tx: Transaction, search: ProductSearch, { sort, page, pageSize }: { sort: ProductSort; page: number; pageSize: number }) {
  const where = sql`${onSale(search)} AND ${chosen(search)}`;
  const limit = sql`LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const order = () => {
    if (sort === "name") return sql`p.name, p.id`;
    if (sort === "relevance" && search.matches?.length) return sql`FIELD(p.id, ${join(search.matches)})`;
    return sql`p.published_at DESC, p.id DESC`;
  };
  const [rows, [count]] = await Promise.all([
    sort === "price" || sort === "-price"
      ? idsByPrice(tx, search, sort === "-price", limit)
      : tx.$queryRaw<IdRow[]>`SELECT p.id FROM products p WHERE ${where} ORDER BY ${order()} ${limit}`,
    tx.$queryRaw<{ total: unknown }[]>`SELECT COUNT(*) AS total FROM products p WHERE ${where}`,
  ]);
  return { ids: idsOf(rows), total: Number(count?.total ?? 0) };
}

/** The product after this one among those sharing a category, in the order of "newest". */
export async function findNext(tx: Transaction, lists: BuyerLists, { id, publishedAt, categories }: { id: bigint; publishedAt: Date | null; categories: { categoryId: bigint }[] }) {
  if (!publishedAt || !categories.length) return null;
  const [next] = await tx.$queryRaw<{ name: string; slug: string }[]>`
    SELECT p.name, p.slug FROM products p
    WHERE ${onSale({ lists })} AND ${chosen({ lists, categoryIds: categories.map(({ categoryId }) => categoryId) })}
      AND (p.published_at < ${publishedAt} OR (p.published_at = ${publishedAt} AND p.id < ${id}))
    ORDER BY p.published_at DESC, p.id DESC LIMIT 1`;
  return next ?? null;
}

/** The choices for each filter. A count says how many products there are if that choice is made and the other filters stay. */
export async function countChoices(tx: Transaction, search: ProductSearch) {
  type Row = { kind: string; value: string; name: string; position: unknown; count: unknown };
  // One question for all filters. The limit is never reached: it makes MySQL work out the products on sale once instead of for each filter.
  const rows = await tx.$queryRaw<Row[]>`
    WITH RECURSIVE above (category_id, ancestor_id) AS (
      SELECT id, id FROM categories WHERE archived_at IS NULL
      UNION SELECT a.category_id, t.id FROM above a JOIN categories c ON c.id = a.ancestor_id JOIN categories t ON t.id = c.parent_id AND t.archived_at IS NULL
    ), offered AS (SELECT p.id, p.brand_id, p.class_id FROM products p WHERE ${onSale(search)} LIMIT 1000000)
    SELECT 'brand' AS kind, c.slug AS value, c.name, 0 AS position, COUNT(*) AS count
      FROM offered p JOIN brands c ON c.id = p.brand_id WHERE ${chosen(search, "brand")} GROUP BY c.id
    UNION ALL SELECT 'classification', c.\`key\`, c.name, 0, COUNT(*)
      FROM offered p JOIN regulatory_classes c ON c.id = p.class_id WHERE ${chosen(search, "classification")} GROUP BY c.id
    UNION ALL SELECT 'country', c.country_of_origin, c.country_of_origin, 0, COUNT(*)
      FROM offered p JOIN product_compliance c ON c.product_id = p.id WHERE c.country_of_origin IS NOT NULL AND ${chosen(search, "country")} GROUP BY c.country_of_origin
    -- A product counts for its category and for every category above it.
    UNION ALL SELECT 'category', c.slug, c.name, c.position, COUNT(DISTINCT p.id)
      FROM offered p JOIN product_categories pc ON pc.product_id = p.id JOIN above a ON a.category_id = pc.category_id JOIN categories c ON c.id = a.ancestor_id
      WHERE ${chosen(search, "categoryIds")} GROUP BY c.id
    UNION ALL SELECT 'stock', '', '', 0, COUNT(*) FROM offered p WHERE ${chosen({ ...search, inStock: true })}`;
  const choices = (wanted: string) =>
    rows
      .filter(({ kind }) => kind === wanted)
      .sort((a, b) => Number(a.position) - Number(b.position) || a.name.localeCompare(b.name))
      .map(({ value, name, count }) => ({ value, name, count: Number(count) }));
  return { brands: choices("brand"), classifications: choices("classification"), countries: choices("country"), categories: choices("category"), inStock: choices("stock")[0]?.count ?? 0 };
}
