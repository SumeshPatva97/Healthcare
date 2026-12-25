import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { busyTransaction } from "../../src/lib/transactions.js";
import { redeemCoupon } from "../../src/modules/pricing/coupons.js";
import { breakFor, loadPrices } from "../../src/modules/pricing/prices.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
let admin: Awaited<ReturnType<typeof h.createStaff>>;
const lists: Record<string, string> = {};
beforeAll(async () => {
  admin = await h.createStaff({ role: "admin" });
  for (const row of await db.priceList.findMany({ where: { defaultFor: { not: null } } })) lists[row.kind] = row.publicId;
});
const setPrices = (list: string, variant: string, breaks: [number, number][]) =>
  admin.client.put(`/v1/admin/price-lists/${list}/prices/${variant}`, { breaks: breaks.map(([minQuantity, pricePaise]) => ({ minQuantity, pricePaise })) });
const retail = { business: null };
const priceOf = async (variantId: bigint, business: { id: bigint } | null = null) => (await loadPrices(db, { business }, [variantId])).get(variantId)!;

describe("price lists", () => {
  it("uses the highest quantity break that applies", async () => {
    const { variant } = await h.createProduct();
    expect((await setPrices(lists.WHOLESALE!, variant.publicId, [[1, 70_00], [10, 60_00], [50, 50_00]])).status).toBe(200);
    const business = await h.createOrganisation({ status: "APPROVED" });
    const price = await priceOf(variant.id, business);
    expect([1, 9, 10, 49, 50, 500].map((quantity) => breakFor(price, quantity)?.pricePaise)).toEqual([70_00, 70_00, 60_00, 60_00, 50_00, 50_00]);
    expect(price.taxIncluded).toBe(false);
  });

  it("refuses breaks in the wrong order and a retail price above any MRP on sale", async () => {
    const { variant } = await h.createProduct({ mrpPaise: 100_00 });
    const problem = async (breaks: [number, number][]) => (await setPrices(lists.RETAIL!, variant.publicId, breaks)).body.error?.fields?.[0]?.path;
    expect(await problem([[2, 90_00]])).toBe("breaks.0.minQuantity");
    expect(await problem([[1, 90_00], [5, 95_00]])).toBe("breaks.1.pricePaise");
    expect(await problem([[1, 100_01]])).toBe("breaks.0.pricePaise");
    expect(await problem([[1, 100_00]])).toBeUndefined();
    // An older batch with a lower printed MRP sets the limit.
    await h.createBatch(variant.id, { mrpPaise: 95_00 });
    expect(await problem([[1, 95_01]])).toBe("breaks.0.pricePaise");
    expect(await problem([[1, 95_00]])).toBeUndefined();
  });

  it("uses the list of the business, then the wholesale list, then the retail price without GST", async () => {
    const { variant } = await h.createProduct({ mrpPaise: 118_00, retailPaise: 118_00, taxBasisPoints: 1800 });
    const business = await h.createOrganisation({ status: "APPROVED" });
    const price = async () => (await priceOf(variant.id, business)).breaks[0]?.pricePaise;
    expect(await price()).toBe(100_00);
    await setPrices(lists.WHOLESALE!, variant.publicId, [[1, 80_00]]);
    expect(await price()).toBe(80_00);
    const own = (await admin.client.post("/v1/admin/price-lists", { name: `List ${randomUUID()}` })).body.id;
    await setPrices(own, variant.publicId, [[1, 75_00]]);
    expect((await admin.client.put(`/v1/admin/organisations/${business.publicId}/price-list`, { priceListId: own })).status).toBe(200);
    expect(await price()).toBe(75_00);
    expect((await priceOf(variant.id)).breaks[0]?.pricePaise).toBe(118_00);
  });

  it("shows wholesale prices only to an approved business", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    await setPrices(lists.WHOLESALE!, product.variant.publicId, [[1, 41_23]]);
    const approved = await h.createOrganisation({ status: "APPROVED" });
    const waiting = await h.createOrganisation();
    const path = `/v1/store/products/${product.slug}`;
    const seen = async (client: { get(path: string): Promise<{ body: unknown }> }) => JSON.stringify([(await client.get(path)).body, (await client.get(`/v1/store/products?q=${product.name}`)).body]);
    expect(await seen(approved.owner.client)).toContain("4123");
    for (const client of [h.client("customer"), waiting.owner.client, (await h.createCustomer()).client]) expect(await seen(client)).not.toContain("4123");
    await db.organisation.update({ where: { id: approved.id }, data: { status: "SUSPENDED" } });
    expect(await seen(approved.owner.client)).not.toContain("4123");
  });
});

describe("discounts", () => {
  const offer = (extra: object) => ({ name: "Offer", kind: "PERCENT", value: 1000, audience: "ALL", startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: null, target: null, ...extra });

  it("gives the best live discount for a category and its subcategories, and does not add them up", async () => {
    const { variant, category, brand } = await h.createProduct({ retailPaise: 90_00 });
    const parent = await db.category.create({ data: { name: "Parent", slug: `parent-${randomUUID()}` } });
    await db.category.update({ where: { id: category.id }, data: { parentId: parent.id } });
    const add = async (extra: object) => expect((await admin.client.post("/v1/admin/discounts", offer(extra))).status).toBe(201);
    await add({ target: { type: "CATEGORY", id: parent.publicId } });
    await add({ kind: "AMOUNT", value: 20_00, target: { type: "BRAND", id: brand.publicId } });
    await add({ value: 5000, target: { type: "BRAND", id: brand.publicId }, startsAt: new Date(Date.now() + 60_000).toISOString() });
    await add({ value: 6000, target: { type: "BRAND", id: brand.publicId }, audience: "BUSINESS" });
    expect((await priceOf(variant.id)).breaks).toEqual([{ minQuantity: 1, pricePaise: 70_00, beforeDiscountPaise: 90_00 }]);
    expect((await admin.client.post("/v1/admin/discounts", offer({ value: 9500 }))).status).toBe(400);
  });
});

describe("coupons", () => {
  const coupon = async (extra: object) => {
    const code = `T-${randomUUID().slice(0, 12)}`.toUpperCase();
    const body = { code, kind: "AMOUNT", value: 50_00, audience: "ALL", startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: null, minOrderPaise: 0, maxDiscountPaise: null, usageLimit: null, perCustomerLimit: null, ...extra };
    expect((await admin.client.post("/v1/admin/coupons", body)).status).toBe(201);
    return code;
  };
  const use = (code: string, customerKey: string = randomUUID(), subtotalPaise = 500_00) =>
    busyTransaction(db, async (tx) => {
      // Reading first is what checkout does. The limit must hold even so.
      await tx.coupon.findUnique({ where: { code } });
      return redeemCoupon(tx, { code, customerKey, subtotalPaise, buyer: retail, reference: randomUUID() });
    });

  it("never goes over its limits when many people use it at once", async () => {
    const limited = await coupon({ usageLimit: 5 });
    const results = await Promise.allSettled(Array.from({ length: 30 }, () => use(limited)));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(5);
    const once = await coupon({ perCustomerLimit: 1 });
    const same = await Promise.allSettled(Array.from({ length: 10 }, () => use(once, "one-person")));
    expect(same.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  });

  it("checks the order amount, the dates and the largest saving", async () => {
    await expect(use(await coupon({ minOrderPaise: 600_00 }))).rejects.toThrow(/at least ₹600/);
    await expect(use(await coupon({ startsAt: new Date(Date.now() + 60_000).toISOString() }))).rejects.toThrow(/not valid/);
    await expect(use(await coupon({ audience: "BUSINESS" }))).rejects.toThrow(/not valid/);
    expect(await use(await coupon({ kind: "PERCENT", value: 5000, maxDiscountPaise: 100_00 }))).toBe(100_00);
    expect(await use(await coupon({ value: 900_00 }), "x", 500_00)).toBe(500_00);
  });
});

describe("tax rates", () => {
  it("changes a rate from a future date and keeps the earlier one", async () => {
    const superadmin = await h.createStaff({ role: "superadmin" });
    const { variant, taxClass } = await h.createProduct({ taxBasisPoints: 1800 });
    const path = `/v1/admin/tax-rates/${taxClass.publicId}/rates`;
    const [today, next] = [toDay(indiaDate()), toDay(addDays(indiaDate(), 10))];
    expect((await admin.client.post(path, { rateBasisPoints: 500, startsOn: next })).status).toBe(403);
    expect((await superadmin.client.post(path, { rateBasisPoints: 500, startsOn: today })).body.error.fields[0].path).toBe("startsOn");
    const saved = await superadmin.client.post(path, { rateBasisPoints: 500, startsOn: next });
    expect(saved.body).toMatchObject({ currentRate: 1800, rates: [{ rateBasisPoints: 500, startsOn: next, endsOn: null }, { rateBasisPoints: 1800, endsOn: toDay(addDays(indiaDate(), 9)) }] });
    const on = async (days: number) => (await loadPrices(db, retail, [variant.id], new Date(Date.now() + days * 86_400_000))).get(variant.id)?.taxRateBasisPoints;
    expect([await on(9), await on(10)]).toEqual([1800, 500]);
  });
});
