import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const harness = createHarness();
const { db } = harness;
afterAll(harness.close);

const WISHLIST = "/v1/store/wishlist";
type Client = ReturnType<typeof harness.client>;
const saved = async (client: Client) => (await client.get(WISHLIST)).body.data as string[];

describe("wishlist", () => {
  it("shows the newest first, and a repeated save changes nothing", async () => {
    const { client } = await harness.createCustomer();
    const [first, second] = [await harness.createProduct({ status: "PUBLISHED" }), await harness.createProduct({ status: "PUBLISHED" })];
    for (const { publicId } of [first, second, first]) expect((await client.put(`${WISHLIST}/${publicId}`)).status).toBe(204);
    expect((await client.get(WISHLIST)).body).toEqual({ data: [second.publicId, first.publicId] });
    for (let time = 0; time < 2; time += 1) expect((await client.delete(`${WISHLIST}/${second.publicId}`)).status).toBe(204);
    expect(await saved(client)).toEqual([first.publicId]);
  });

  it("belongs to one customer only", async () => {
    const [owner, stranger] = [await harness.createCustomer(), await harness.createCustomer()];
    const { publicId } = await harness.createProduct({ status: "PUBLISHED" });
    await owner.client.put(`${WISHLIST}/${publicId}`);
    expect(await saved(stranger.client)).toEqual([]);
    expect((await stranger.client.delete(`${WISHLIST}/${publicId}`)).status).toBe(204);
    expect(await saved(owner.client)).toEqual([publicId]);

    const visitor = harness.client("customer");
    expect((await visitor.get(WISHLIST)).status).toBe(401);
    expect((await visitor.put(`${WISHLIST}/${publicId}`)).status).toBe(401);
  });

  it("holds only products on sale, and brings one back when it returns", async () => {
    const { client } = await harness.createCustomer();
    const [draft, unpriced, product] = [
      await harness.createProduct(),
      await harness.createProduct({ status: "PUBLISHED", retailPaise: null }),
      await harness.createProduct({ status: "PUBLISHED" }),
    ];
    for (const id of [draft.publicId, unpriced.publicId, randomUUID()]) expect((await client.put(`${WISHLIST}/${id}`)).status).toBe(404);
    await client.put(`${WISHLIST}/${product.publicId}`);
    await db.product.update({ where: { id: product.id }, data: { status: "ARCHIVED" } });
    expect(await saved(client)).toEqual([]);
    await db.product.update({ where: { id: product.id }, data: { status: "PUBLISHED" } });
    expect(await saved(client)).toEqual([product.publicId]);
  });

  it("is correct when the same product is saved many times at once, and stops at one hundred", async () => {
    const { client, id: customerId } = await harness.createCustomer();
    const product = await harness.createProduct({ status: "PUBLISHED" });
    const results = await Promise.all(Array.from({ length: 5 }, () => client.put(`${WISHLIST}/${product.publicId}`)));
    expect(results.map(({ status }) => status)).toEqual([204, 204, 204, 204, 204]);
    expect(await db.wishlistItem.count({ where: { customerId } })).toBe(1);

    const retail = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "RETAIL" } });
    const { name, brandId, brandName, classId, taxClassId } = product;
    const others = [];
    for (let index = 0; index < 100; index += 1) {
      const mark = randomUUID();
      others.push(await db.product.create({
        data: {
          name, brandId, brandName, classId, taxClassId, slug: `many-${mark}`, status: "PUBLISHED",
          variants: { create: { sku: mark, name: "Standard", netQuantity: "1 unit", weightGrams: 1, mrpPaise: 100, prices: { create: { priceListId: retail.id, minQuantity: 1, pricePaise: 100 } } } },
        },
      }));
    }
    await db.wishlistItem.createMany({ data: others.slice(0, 98).map(({ id: productId }) => ({ customerId, productId })) });
    const last = await Promise.all(others.slice(98).map(({ publicId }) => client.put(`${WISHLIST}/${publicId}`)));
    expect(last.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect(await saved(client)).toHaveLength(100);
  });
});
