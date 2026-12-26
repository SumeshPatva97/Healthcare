import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { busyTransaction } from "../../src/lib/transactions.js";
import { JOBS, runIfDue } from "../../src/modules/jobs/jobs.js";
import { findStockDifferences, recordMovement, releaseExpiredReservations, releaseStock, reserveStock, sellableUnits } from "../../src/modules/stock/stock.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
let admin: Staff;
beforeAll(async () => void (admin = await h.createStaff({ role: "admin" })));

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const reserve = (items: { variantId: bigint; quantity: number }[], reference = randomUUID(), expiresAt = inMinutes(15)) =>
  busyTransaction(db, (tx) => reserveStock(tx, { reference, items, expiresAt })).then(() => reference);
const levelOf = (id: bigint) => db.stockLevel.findUniqueOrThrow({ where: { id } });

describe("reservations", () => {
  it("sells exactly 10 units when 50 buyers want the last 10", async () => {
    const { variant } = await h.createProduct();
    const batches = [await h.createBatch(variant.id, { quantity: 6, expiresInDays: 500 }), await h.createBatch(variant.id, { quantity: 4 })];
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => reserve([{ variantId: variant.id, quantity: 1 }])));
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(10);
    // Everyone else was told there is no stock. Nobody saw a technical failure.
    for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ code: "CONFLICT" });
    const levels = await Promise.all(batches.map(({ level }) => levelOf(level.id)));
    expect(levels.map(({ reserved }) => reserved)).toEqual([6, 4]);
    expect(await sellableUnits(db, [variant.id])).toEqual(new Map([[variant.id, 0]]));
  });

  it("does not deadlock when baskets hold the same products in a different order", async () => {
    const [a, b] = [await h.createProduct(), await h.createProduct()];
    for (const { variant } of [a, b]) await h.createBatch(variant.id, { quantity: 20 });
    const lines = [a, b].map(({ variant }) => ({ variantId: variant.id, quantity: 1 }));
    await Promise.all(Array.from({ length: 20 }, (_, index) => reserve(index % 2 ? lines : [...lines].reverse())));
    expect(await sellableUnits(db, [a.variant.id, b.variant.id])).toEqual(new Map([[a.variant.id, 0], [b.variant.id, 0]]));
  });

  it("takes the earliest expiry first and skips batches that may not be sold", async () => {
    const { variant } = await h.createProduct();
    const later = await h.createBatch(variant.id, { quantity: 5, expiresInDays: 700 });
    const sooner = await h.createBatch(variant.id, { quantity: 5, expiresInDays: 400 });
    const nearExpiry = await h.createBatch(variant.id, { quantity: 5, madeDaysAgo: 100, expiresInDays: 59 });
    const expired = await h.createBatch(variant.id, { quantity: 5, madeDaysAgo: 400, expiresInDays: -1 });
    const blocked = await h.createBatch(variant.id, { quantity: 5, expiresInDays: 300 });
    await db.batch.update({ where: { id: blocked.id }, data: { status: "BLOCKED" } });
    await reserve([{ variantId: variant.id, quantity: 7 }]);
    const reserved = await Promise.all([sooner, later, nearExpiry, expired, blocked].map(async ({ level }) => (await levelOf(level.id)).reserved));
    expect(reserved).toEqual([5, 2, 0, 0, 0]);
    await expect(reserve([{ variantId: variant.id, quantity: 4 }])).rejects.toMatchObject({ code: "CONFLICT" });
    // The failed attempt held nothing.
    expect((await levelOf(later.level.id)).reserved).toBe(2);
  });

  it("returns stock when a reservation expires, once only", async () => {
    const { variant } = await h.createProduct();
    const { level } = await h.createBatch(variant.id);
    const old = await reserve([{ variantId: variant.id, quantity: 3 }], randomUUID(), inMinutes(-1));
    await reserve([{ variantId: variant.id, quantity: 2 }]);
    await Promise.all([releaseExpiredReservations(db), releaseExpiredReservations(db), busyTransaction(db, (tx) => releaseStock(tx, old, "RELEASED"))]);
    expect((await levelOf(level.id)).reserved).toBe(2);
    expect(await findStockDifferences(db)).toEqual([]);
  });

  it("gives other stock back when one reservation cannot be released", async () => {
    const [broken, good] = [await h.createProduct(), await h.createProduct()];
    const [{ level: brokenLevel }, { level }] = [await h.createBatch(broken.variant.id), await h.createBatch(good.variant.id)];
    await reserve([{ variantId: broken.variant.id, quantity: 2 }], randomUUID(), inMinutes(-10));
    await reserve([{ variantId: good.variant.id, quantity: 3 }], randomUUID(), inMinutes(-1));
    await db.stockLevel.update({ where: { id: brokenLevel.id }, data: { reserved: 0 } });
    await expect(releaseExpiredReservations(db)).rejects.toThrow();
    const { reserved } = await levelOf(level.id);
    await db.stockLevel.update({ where: { id: brokenLevel.id }, data: { reserved: 2 } });
    await releaseExpiredReservations(db);
    expect(reserved).toBe(0);
    expect((await levelOf(brokenLevel.id)).reserved).toBe(0);
  });

  it("does not let staff remove units that are promised to a customer", async () => {
    const { variant } = await h.createProduct();
    const batch = await h.createBatch(variant.id, { quantity: 10 });
    await reserve([{ variantId: variant.id, quantity: 8 }]);
    const path = `/v1/admin/batches/${batch.publicId}/movements`;
    expect((await admin.client.post(path, { type: "DAMAGE", quantity: -3, reason: "Broken seal" })).status).toBe(409);
    expect((await admin.client.post(path, { type: "DAMAGE", quantity: -2, reason: "Broken seal" })).body).toMatchObject({ onHand: 8, reserved: 8 });
  });
});

describe("batches", () => {
  const body = (variantId: string, extra: object = {}) => ({
    variantId, batchNumber: `B-${randomUUID().slice(0, 8)}`, manufacturedOn: toDay(addDays(indiaDate(), -10)), expiresOn: toDay(addDays(indiaDate(), 355)), mrpPaise: 100_00, quantity: 25, ...extra,
  });

  it("records who received a batch, and works out its last selling day", async () => {
    const { variant } = await h.createProduct();
    const { status, body: batch } = await admin.client.post("/v1/admin/batches", body(variant.publicId));
    expect(status).toBe(201);
    // 30% of 365 days is 110 days, which is stricter than 60.
    expect(batch).toMatchObject({ onHand: 25, sellable: "YES", sellUntil: toDay(addDays(indiaDate(), 355 - 110)) });
    expect(batch.movements).toMatchObject([{ type: "RECEIPT", quantity: 25, by: admin.name }]);
    expect((await h.audit(batch.id)).map(({ action }) => action)).toEqual(["batch.received"]);
  });

  it("refuses wrong dates, a repeated number and an MRP below the selling price", async () => {
    const { variant } = await h.createProduct();
    const send = async (extra: object) => (await admin.client.post("/v1/admin/batches", body(variant.publicId, extra))).body.error?.fields?.[0]?.path;
    expect(await send({ expiresOn: "2020-01-01", manufacturedOn: "2021-01-01" })).toBe("expiresOn");
    expect(await send({ mrpPaise: 80_00 })).toBe("mrpPaise");
    expect(await send({ batchNumber: "SAME" })).toBeUndefined();
    expect(await send({ batchNumber: "SAME" })).toBe("batchNumber");
  });

  it("applies new shelf life limits to existing batches", async () => {
    const { variant, category } = await h.createProduct();
    const batch = await h.createBatch(variant.id, { madeDaysAgo: 0, expiresInDays: 100 });
    const lastDay = async () => toDay((await db.batch.findUniqueOrThrow({ where: { id: batch.id } })).sellUntil);
    expect(await lastDay()).toBe(toDay(addDays(indiaDate(), 40)));
    const input = { name: category.name, slug: category.slug, parentId: null, position: 0, minShelfPercent: 10, minShelfDays: 20 };
    expect((await admin.client.patch(`/v1/admin/categories/${category.publicId}`, input)).status).toBe(200);
    expect(await lastDay()).toBe(toDay(addDays(indiaDate(), 80)));
  });

  it("stops a recalled batch for good", async () => {
    const { variant } = await h.createProduct();
    const batch = await h.createBatch(variant.id);
    const recall = await admin.client.post("/v1/admin/recalls", { batchId: batch.publicId, reason: "Failed a purity test" });
    expect(recall.body).toMatchObject({ status: "RECALLED", sellable: "RECALLED", recalls: [{ reason: "Failed a purity test" }] });
    expect((await admin.client.post(`/v1/admin/batches/${batch.publicId}/unblock`, { reason: "Mistake" })).status).toBe(409);
    expect((await admin.client.post("/v1/admin/recalls", { batchId: batch.publicId, reason: "Again" })).status).toBe(409);
    await expect(reserve([{ variantId: variant.id, quantity: 1 }])).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("daily stock check", () => {
  const job = JOBS.find(({ name }) => name === "stock-check")!;

  it("reports a quantity that does not match its history, and runs once however many workers there are", async () => {
    const { variant } = await h.createProduct({ status: "PUBLISHED" });
    const { publicId, level } = await h.createBatch(variant.id);
    await db.stockLevel.update({ where: { id: level.id }, data: { onHand: 12 } });
    await db.jobRun.deleteMany({ where: { name: job.name } });
    try {
      expect(await findStockDifferences(db)).toEqual([{ batch: publicId, onHand: 12, moved: 10, reserved: 0, held: 0 }]);
      const runs = await Promise.all([runIfDue(h.services, job), runIfDue(h.services, job), runIfDue(h.services, job)]);
      expect(runs.filter(Boolean)).toHaveLength(1);
      expect((await admin.client.get("/v1/admin/stock/alerts")).body.check).toMatchObject({ differences: 1 });
    } finally {
      await busyTransaction(db, (tx) => recordMovement(tx, { levelId: level.id, type: "ADJUSTMENT", quantity: 1, staffId: null }));
      await db.stockLevel.update({ where: { id: level.id }, data: { onHand: 11 } });
    }
    expect(await findStockDifferences(db)).toEqual([]);
  });

  it("lists products that are running low", async () => {
    const { variant } = await h.createProduct({ status: "PUBLISHED" });
    await h.createBatch(variant.id, { quantity: 3 });
    const mine = expect.objectContaining({ sellable: 3, variant: expect.objectContaining({ id: variant.publicId }) });
    expect((await admin.client.get(`/v1/admin/stock?q=${variant.sku}`)).body.data).toEqual([mine]);
    const { low } = (await admin.client.get("/v1/admin/stock/alerts")).body as { low: { sellable: number; lowStockLevel: number }[] };
    expect(low.every(({ sellable, lowStockLevel }) => sellable <= lowStockLevel)).toBe(true);
    // The list ends at 100, emptiest first. Tests in other files, which run at the same time, can fill it with products that have no stock.
    if (low.length < 100) expect(low).toContainEqual(mine);
    else expect(low.every(({ sellable }) => sellable <= 3)).toBe(true);
  });
});
