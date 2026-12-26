import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { busyTransaction } from "../../src/lib/transactions.js";
import { reserveStock } from "../../src/modules/stock/stock.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Client = ReturnType<typeof h.client>;
type Card = { id: string; name: string; from: { pricePaise: number; taxIncluded: boolean } };
type Choice = { value: string; count: number };

const guest = h.client("customer");
const lists: Record<string, bigint> = {};
beforeAll(async () => {
  for (const row of await db.priceList.findMany({ where: { defaultFor: { not: null } } })) lists[row.kind] = row.id;
});

/** A category of its own for each test, so other products do not disturb the counts. */
async function shelf() {
  const slug = `shelf-${randomUUID()}`;
  const category = await db.category.create({ data: { name: slug, slug } });
  const add = async (options: Parameters<typeof h.createProduct>[0] = {}) => {
    const product = await h.createProduct({ status: "PUBLISHED", ...options });
    await db.category.update({ where: { id: product.category.id }, data: { parentId: category.id } });
    return product;
  };
  return { slug, category, add };
}
const listed = async (client: Client, query: string) => (await client.get(`/v1/store/products?pageSize=100&${query}`)).body as { data: Card[]; meta: { total: number } };
const setPrice = (priceListId: bigint, variantId: bigint, pricePaise: number, minQuantity = 1) => db.priceListItem.create({ data: { priceListId, variantId, pricePaise, minQuantity } });

describe("who sees which price", () => {
  it("gives business prices to an approved business only, on every address", async () => {
    const { slug, add } = await shelf();
    const [cheap, dear] = [await add({ retailPaise: 80_00 }), await add({ retailPaise: 90_00 })];
    // In the business list the order is the other way round, so the order of a list could give it away.
    await setPrice(lists.WHOLESALE!, cheap.variant.id, 61_23);
    await setPrice(lists.WHOLESALE!, dear.variant.id, 51_23);
    await db.discount.create({ data: { name: "Business offer", kind: "AMOUNT", value: 1_00, audience: "BUSINESS", productId: dear.id, startsAt: new Date(Date.now() - 1000) } });
    // This one has only a business price.
    const businessOnly = await add({ retailPaise: null });
    await setPrice(lists.WHOLESALE!, businessOnly.variant.id, 41_23);

    const approved = await h.createOrganisation({ status: "APPROVED" });
    const waiting = await h.createOrganisation();
    const suspended = await h.createOrganisation({ status: "APPROVED" });
    await db.organisation.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });

    const answers = async (client: Client) => {
      const paths = [
        ...["relevance", "newest", "name", "price", "-price"].map((sort) => `/v1/store/products?category=${slug}&sort=${sort}`),
        `/v1/store/products?q=${encodeURIComponent(dear.name)}&sort=price`,
        `/v1/store/products?ids=${[cheap, dear, businessOnly].map(({ publicId }) => publicId).join(",")}`,
        `/v1/store/product-filters?category=${slug}`,
        ...[cheap, dear, businessOnly].map((product) => `/v1/store/products/${product.slug}`),
      ];
      const bodies = [];
      for (const path of paths) bodies.push((await client.get(path)).body);
      return bodies;
    };
    const order = (body: { data: Card[] }) => body.data.map(({ name }) => name);

    const business = await answers(approved.owner.client);
    expect(JSON.stringify(business)).toContain(`"pricePaise":5023`);
    expect(order(business[3])).toEqual([businessOnly.name, dear.name, cheap.name]);

    for (const client of [guest, waiting.owner.client, suspended.owner.client, (await h.createCustomer()).client]) {
      const seen = await answers(client);
      expect(JSON.stringify(seen)).not.toMatch(/Paise":(?:6123|5123|5023|4123)\b|"taxIncluded":false/);
      expect(JSON.stringify(seen.slice(0, -1))).not.toContain(businessOnly.name);
      expect(order(seen[3])).toEqual([cheap.name, dear.name]);
      expect(seen.at(-1).error.code).toBe("NOT_FOUND");
    }
  });
});

describe("sorting by price", () => {
  it("orders by the price each buyer is shown, with lists, breaks and discounts", async () => {
    const { slug, category, add } = await shelf();
    const own = await db.priceList.create({ data: { name: `Own ${randomUUID()}`, kind: "WHOLESALE" } });
    const business = await h.createOrganisation({ status: "APPROVED" });
    await db.organisation.update({ where: { id: business.id }, data: { priceListId: own.id } });

    // Fixed but irregular amounts, so rounding and overlapping rules are tried in many combinations.
    const amount = (index: number, step: number) => 30_00 + ((index * step) % 60_00);
    const products = [];
    for (let index = 1; index <= 14; index++) {
      const product = await add({ retailPaise: amount(index, 1777), mrpPaise: 200_00, taxBasisPoints: [0, 500, 1800][index % 3]! });
      products.push(product);
      const second = await db.productVariant.create({ data: { productId: product.id, sku: `B-${randomUUID()}`, name: "Second", netQuantity: "2 units", weightGrams: 1, mrpPaise: 200_00, wholesaleMinQuantity: 10 } });
      await setPrice(lists.RETAIL!, second.id, amount(index, 2333));
      if (index % 2) {
        await setPrice(lists.WHOLESALE!, second.id, amount(index, 911));
        await setPrice(lists.WHOLESALE!, second.id, 25_00 + index, 10);
        await setPrice(lists.WHOLESALE!, second.id, 1_00, 11);
      }
      if (index % 3 === 0) await setPrice(own.id, product.variant.id, amount(index, 3777));
    }
    const offer = (extra: object) => db.discount.create({ data: { name: "Offer", kind: "PERCENT", value: 1250, audience: "ALL", startsAt: new Date(Date.now() - 1000), ...extra } });
    await offer({ productId: products[0]!.id, kind: "AMOUNT", value: 90_00 });
    await offer({ brandId: products[1]!.brandId, value: 3333 });
    await offer({ categoryId: products[2]!.category.id, value: 4000, audience: "BUSINESS" });
    await offer({ categoryId: products[3]!.category.id, value: 4000, audience: "RETAIL" });
    await offer({ categoryId: category.id, value: 700 });
    await offer({ productId: products[4]!.id, value: 9000, endsAt: new Date(Date.now() - 500) });
    await offer({ productId: products[5]!.id, value: 9000, startsAt: new Date(Date.now() + 600_000) });

    for (const client of [guest, business.owner.client]) {
      const [up, down] = [await listed(client, `category=${slug}&sort=price`), await listed(client, `category=${slug}&sort=-price`)];
      const prices = up.data.map(({ from }) => from.pricePaise);
      expect(prices).toHaveLength(14);
      expect(prices).toEqual(prices.toSorted((a, b) => a - b));
      expect(down.data.map(({ from }) => from.pricePaise)).toEqual(prices.toReversed());
      const pages = [];
      for (const page of [1, 2, 3]) pages.push(...(await client.get(`/v1/store/products?category=${slug}&sort=price&pageSize=5&page=${page}`)).body.data);
      expect(pages.map(({ id }) => id)).toEqual(up.data.map(({ id }) => id));
    }
  });
});

describe("filters", () => {
  it("combines filters, and each count is what choosing it gives", async () => {
    const { slug, add } = await shelf();
    const products: Awaited<ReturnType<typeof add>>[] = [];
    for (let index = 0; index < 8; index++) products.push(await add());
    const supplement = await db.regulatoryClass.findUniqueOrThrow({ where: { key: "supplement" } });
    const [a, b, c, d] = products;
    await db.product.updateMany({ where: { id: { in: [b!.id, c!.id] } }, data: { brandId: a!.brandId } });
    await db.product.updateMany({ where: { id: { in: [a!.id, d!.id] } }, data: { classId: supplement.id } });
    await db.productCompliance.updateMany({ where: { productId: { in: [a!.id, b!.id, d!.id] } }, data: { countryOfOrigin: "DE" } });
    for (const product of [a, b, d]) await h.createBatch(product!.variant.id);
    // Stock that is too close to its expiry date, or already promised to someone, does not count.
    await h.createBatch(c!.variant.id, { expiresInDays: 5 });
    await h.createBatch(products[4]!.variant.id, { quantity: 2 });
    await busyTransaction(db, (tx) => reserveStock(tx, { reference: randomUUID(), expiresAt: new Date(Date.now() + 900_000), items: [{ variantId: products[4]!.variant.id, quantity: 2 }] }));

    const brand = a!.brand.slug;
    const total = async (query: string) => (await listed(guest, query)).meta.total;
    expect(await total(`category=${slug}&brand=${brand}`)).toBe(3);
    expect(await total(`category=${slug}&inStock=true`)).toBe(3);
    expect(await total(`category=${slug}&brand=${brand}&country=DE&inStock=true`)).toBe(2);
    expect(await total(`category=${slug}&brand=${brand}&country=DE&inStock=true&classification=supplement`)).toBe(1);

    const chosen: Record<string, string>[] = [{ category: slug }, { category: slug, brand }, { category: slug, country: "DE", inStock: "true" }, { category: slug, classification: "supplement", brand }];
    for (const filters of chosen) {
      const choices = (await guest.get(`/v1/store/product-filters?${new URLSearchParams(filters)}`)).body;
      const names = { brands: "brand", classifications: "classification", countries: "country" } as const;
      for (const [group, name] of Object.entries(names)) {
        expect(choices[group].length).toBeGreaterThan(0);
        for (const { value, count } of choices[group] as Choice[]) expect(await total(String(new URLSearchParams({ ...filters, [name]: value })))).toBe(count);
      }
      expect(await total(String(new URLSearchParams({ ...filters, inStock: "true" })))).toBe(choices.inStock);
      const here = (choices.categories as Choice[]).find(({ value }) => value === slug);
      expect(here?.count).toBe(await total(String(new URLSearchParams(filters))));
    }
  });

  it("answers odd values without failing", async () => {
    const { slug } = await shelf();
    expect((await listed(guest, `category=${slug}`)).data).toEqual([]);
    const statuses: Record<string, number> = {
      "q=%25_%5C": 200, "q=%27%29%3B--": 200, "q=%2B-%22%28%40*": 200, "brand=no-such-brand": 200, "country=ZZ": 200, "classification=%27x": 200, "page=9999": 200,
      "category=no-such-category": 404, "brand=A%20B": 400, "country=india": 400, "sort=cheapest": 400, "page=0": 400, "page=x": 400, "inStock=maybe": 400, "ids=1": 400, "brand=a&brand=b": 400,
    };
    for (const [query, status] of Object.entries(statuses)) expect([query, (await guest.get(`/v1/store/products?${query}`)).status]).toEqual([query, status]);
  });

  it("finds a product with a percent sign or a short name by its exact letters", async () => {
    const { add } = await shelf();
    const product = await add();
    await db.product.update({ where: { id: product.id }, data: { name: "D3 5%" } });
    expect((await listed(guest, "q=5%25")).data.map(({ id }) => id)).toEqual([product.publicId]);
  });
});

describe("what is not on sale", () => {
  it("appears nowhere", async () => {
    const { slug, add } = await shelf();
    const live = await add();
    const hidden = [await add({ status: "DRAFT" }), await add({ status: "IN_REVIEW" }), await add()];
    await db.product.update({ where: { id: hidden[2]!.id }, data: { status: "ARCHIVED" } });
    const withoutVariant = await add();
    await db.productVariant.update({ where: { id: withoutVariant.variant.id }, data: { archivedAt: new Date() } });
    hidden.push(withoutVariant);

    const ids = [live, ...hidden].map(({ publicId }) => publicId).join(",");
    for (const query of [`category=${slug}`, `category=${slug}&sort=price`, `ids=${ids}`]) {
      const { data, meta } = await listed(guest, query);
      expect([data.map(({ id }) => id), meta.total]).toEqual([[live.publicId], 1]);
    }
    for (const product of hidden) {
      expect((await listed(guest, `q=${product.name}`)).data).toEqual([]);
      expect((await guest.get(`/v1/store/products/${product.slug}`)).status).toBe(404);
    }
    const { brands } = (await guest.get(`/v1/store/product-filters?category=${slug}`)).body;
    expect(brands).toEqual([{ value: live.brand.slug, name: live.brand.name, count: 1 }]);
    const paths = (await guest.get("/v1/store/sitemap")).body.data.map(({ path }: { path: string }) => path);
    expect(paths).toContain(`/products/${live.slug}`);
    expect(paths).toContain(`/categories/${slug}`);
    for (const product of hidden) expect(paths).not.toContain(`/products/${product.slug}`);
  });

  it("leads from one product to the next in its category, and only to what this buyer can buy", async () => {
    const category = await db.category.create({ data: { name: "Row", slug: `row-${randomUUID()}` } });
    const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 0, minutes));
    const add = async (minutes: number, options: Parameters<typeof h.createProduct>[0] = {}) => {
      const product = await h.createProduct({ status: "PUBLISHED", ...options });
      await db.product.update({ where: { id: product.id }, data: { publishedAt: at(minutes), categories: { create: { categoryId: category.id } } } });
      return product;
    };
    const last = await add(1);
    const sameTime = [await add(2), await add(2)];
    await add(3, { status: "DRAFT" });
    const businessOnly = await add(4, { retailPaise: null });
    await setPrice(lists.WHOLESALE!, businessOnly.variant.id, 41_23);
    const first = await add(5);
    const elsewhere = await h.createProduct({ status: "PUBLISHED" });

    const next = async (client: Client, slug: string) => (await client.get(`/v1/store/products/${slug}`)).body.next;
    const walked = [];
    for (let slug: string | undefined = first.slug; slug; slug = (await next(guest, slug))?.slug) walked.push(slug);
    expect(walked).toEqual([first.slug, sameTime[1]!.slug, sameTime[0]!.slug, last.slug]);
    expect(await next(guest, elsewhere.slug)).toBeNull();
    const approved = await h.createOrganisation({ status: "APPROVED" });
    expect(await next(approved.owner.client, first.slug)).toEqual({ name: businessOnly.name, slug: businessOnly.slug });
  });

  it("keeps unpublished pages and archived categories out of the sitemap", async () => {
    const mark = randomUUID();
    await db.category.create({ data: { name: "Old", slug: `old-${mark}`, archivedAt: new Date() } });
    await db.page.create({ data: { kind: "ARTICLE", slug: `draft-${mark}`, versions: { create: { number: 1, title: "Draft", blocks: [] } } } });
    expect(JSON.stringify((await guest.get("/v1/store/sitemap")).body)).not.toContain(mark);
  });
});

describe("cards", () => {
  it("keeps the chosen order and shows only approved reviews", async () => {
    const { add } = await shelf();
    const products = [await add(), await add(), await add()];
    const wanted = [2, 0, 1].map((index) => products[index]!.publicId);
    const review = async (status: "APPROVED" | "PENDING", rating: number) =>
      db.productReview.create({ data: { productId: products[0]!.id, customerId: (await h.createCustomer()).id, authorName: "A", rating, body: "Good", status } });
    await Promise.all([review("APPROVED", 5), review("APPROVED", 4), review("PENDING", 1)]);
    const { data } = await listed(guest, `ids=${wanted.join(",")}`);
    expect(data.map(({ id }) => id)).toEqual(wanted);
    expect(data[1]).toMatchObject({ rating: { average: 4.5, count: 2 }, netQuantity: "1 unit" });
    expect(data[0]).toMatchObject({ rating: null });
    expect((await guest.get(`/v1/store/products/${products[0]!.slug}`)).body.rating).toEqual({ average: 4.5, count: 2 });
  });
});
