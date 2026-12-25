import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHarness } from "./support/harness.js";

// Orders come in Phase 5. Until then the tests decide who has received a product.
const received = vi.hoisted(() => new Set<string>());
vi.mock("../../src/modules/reviews/verified-buyer.js", () => ({
  hasReceived: async (_tx: unknown, customerId: bigint, productId: bigint) => received.has(`${customerId}:${productId}`),
}));

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
type Product = Awaited<ReturnType<typeof h.createProduct>>;
let manager: Staff;
let other: Staff;
let reader: Staff;
beforeAll(async () => {
  manager = await h.createStaff({ role: "manager", modules: ["reviews"] });
  other = await h.createStaff({ role: "admin" });
  reader = await h.createStaff({ role: "staff", modules: ["reviews"] });
});

const visitor = h.client("customer");
const publicPath = (product: Product) => `/v1/store/products/${product.slug}/reviews`;
const shown = async (product: Product) => (await visitor.get(publicPath(product))).body;

async function createBuyer(product: Product, name = "Asha Rao") {
  const customer = await h.createCustomer({ name });
  received.add(`${customer.id}:${product.id}`);
  return customer;
}
async function writeReview(product: Product, review: object = {}) {
  const buyer = await createBuyer(product);
  expect((await buyer.client.post(publicPath(product), { rating: 5, text: "Tastes good.", ...review })).status).toBe(200);
  const load = () => db.productReview.findUniqueOrThrow({ where: { productId_customerId: { productId: product.id, customerId: buyer.id } } });
  return { buyer, load, row: await load() };
}
type Seen = { publicId: string; updatedAt: Date };
const approve = (staff: Staff, { publicId, updatedAt }: Seen) => staff.client.post(`/v1/admin/reviews/${publicId}/approve`, { updatedAt: updatedAt.toISOString() });
const reject = (staff: Staff, { publicId, updatedAt }: Seen, note = "Says it cures diabetes.") => staff.client.post(`/v1/admin/reviews/${publicId}/reject`, { updatedAt: updatedAt.toISOString(), note });

describe("what the public sees", () => {
  it("shows and counts approved reviews only, without personal details", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    expect(await shown(product)).toMatchObject({ data: [], average: null, meta: { total: 0 } });
    const good = await writeReview(product, { rating: 5, title: "Fresh", text: "First approved" });
    const fair = await writeReview(product, { rating: 4, text: "Second approved", authorName: "A. R." });
    const bad = await writeReview(product, { rating: 1, text: "Rejected words" });
    await writeReview(product, { rating: 1, text: "Pending words" });
    for (const { row } of [good, fair]) expect((await approve(manager, row)).status).toBe(200);
    expect((await reject(manager, bad.row)).status).toBe(200);

    const body = await shown(product);
    expect(body).toMatchObject({ average: 4.5, meta: { total: 2 } });
    expect(body.spread).toEqual([{ stars: 5, count: 1 }, { stars: 4, count: 1 }, { stars: 3, count: 0 }, { stars: 2, count: 0 }, { stars: 1, count: 0 }]);
    // Without a chosen name, only the first name is shown.
    expect(body.data.map(({ authorName }: { authorName: string }) => authorName)).toEqual(["A. R.", "Asha"]);
    for (const review of body.data) expect(Object.keys(review).sort()).toEqual(["authorName", "createdAt", "id", "rating", "text", "title"]);
    const everything = JSON.stringify(body);
    for (const secret of ["Rao", "Rejected words", "Pending words", "cures", good.buyer.email, good.buyer.publicId]) expect(everything).not.toContain(secret);

    const second = (await visitor.get(`${publicPath(product)}?page=2&pageSize=1`)).body;
    expect([second.data[0].text, second.average, second.meta.total]).toEqual(["First approved", 4.5, 2]);
  });

  it("has no reviews for a product that is not on sale", async () => {
    const product = await h.createProduct();
    const buyer = await createBuyer(product);
    expect((await visitor.get(publicPath(product))).status).toBe(404);
    expect((await buyer.client.post(publicPath(product), { rating: 5, text: "Good" })).status).toBe(404);
  });
});

describe("writing a review", () => {
  it("is only for someone who has received that product", async () => {
    const [product, elsewhere] = [await h.createProduct({ status: "PUBLISHED" }), await h.createProduct({ status: "PUBLISHED" })];
    const buyer = await createBuyer(elsewhere);
    const mine = `/v1/store/products/${product.slug}/my-review`;
    expect((await visitor.get(mine)).status).toBe(401);
    expect((await visitor.post(publicPath(product), { rating: 5, text: "Good" })).status).toBe(401);
    const refused = await buyer.client.post(publicPath(product), { rating: 5, text: "Good" });
    expect([refused.status, refused.body.error.message]).toEqual([403, "You can review a product after you have bought and received it."]);
    expect((await buyer.client.get(mine)).body).toEqual({ canWrite: false, suggestedName: "Asha", review: null });
    expect(await db.productReview.count({ where: { productId: product.id } })).toBe(0);
  });

  it("explains what is wrong with the rating, text and name", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const buyer = await createBuyer(product);
    for (const [body, field] of [
      [{ rating: 0, text: "x" }, "rating"], [{ rating: 6, text: "x" }, "rating"], [{ rating: 4.5, text: "x" }, "rating"], [{ text: "x" }, "rating"],
      [{ rating: 5, text: " " }, "text"], [{ rating: 5, text: "x".repeat(2001) }, "text"], [{ rating: 5, text: "x", authorName: "x".repeat(61) }, "authorName"],
    ] as const) {
      const { status, body: answer } = await buyer.client.post(publicPath(product), body);
      expect([status, answer.error.fields[0].path]).toEqual([400, field]);
    }
  });

  it("hides an approved review after a change until it is approved again", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const { buyer, load, row } = await writeReview(product, { text: "Old text" });
    await approve(manager, row);
    expect((await shown(product)).data).toHaveLength(1);

    expect((await buyer.client.post(publicPath(product), { rating: 2, text: "New text" })).body).toMatchObject({ rating: 2, status: "PENDING" });
    expect(await shown(product)).toMatchObject({ data: [], average: null, meta: { total: 0 } });
    expect((await buyer.client.get(`/v1/store/products/${product.slug}/my-review`)).body).toMatchObject({ canWrite: true, review: { text: "New text", status: "PENDING" } });
    const changed = await load();
    expect(changed).toMatchObject({ id: row.id, moderatorId: null, moderatedAt: null });
    await approve(manager, changed);
    expect(await shown(product)).toMatchObject({ data: [{ text: "New text" }], average: 2 });
  });

  it("keeps one review when several are sent together", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const buyer = await createBuyer(product);
    const answers = await Promise.all([1, 2, 3, 4, 5].map((rating) => buyer.client.post(publicPath(product), { rating, text: `Text ${rating}` })));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    const rows = await db.productReview.findMany({ where: { productId: product.id } });
    expect(rows).toHaveLength(1);
    // Rating and text come from the same request.
    expect(rows[0]!.body).toBe(`Text ${rows[0]!.rating}`);
  });
});

describe("moderation", () => {
  it("never publishes text the moderator has not read", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const { buyer, load, row } = await writeReview(product);
    await buyer.client.post(publicPath(product), { rating: 5, text: "Cures everything" });
    const late = await approve(manager, row);
    expect([late.status, late.body.error.code]).toEqual([409, "CONFLICT"]);
    expect((await load()).status).toBe("PENDING");
    expect(await h.audit(row.publicId)).toEqual([]);
  });

  it("never publishes new text when the change and the approval arrive together", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    for (let round = 0; round < 8; round++) {
      const { buyer, load, row } = await writeReview(product, { text: "Read by a moderator" });
      const [decision] = await Promise.all([approve(manager, row), buyer.client.post(publicPath(product), { rating: 5, text: "Nobody read this" })]);
      expect([200, 409]).toContain(decision.status);
      expect(await load()).toMatchObject({ status: "PENDING", body: "Nobody read this" });
    }
    expect((await shown(product)).data).toEqual([]);
  });

  it("accepts one of two decisions made at the same time, and records it", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const { load, row } = await writeReview(product);
    const answers = await Promise.all([approve(manager, row), reject(other, row)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { status } = await load();
    const entries = await h.audit(row.publicId);
    expect(entries.map(({ action }) => action)).toEqual([`review.${status.toLowerCase()}`]);
    expect(entries[0]!.actorId).toBe(status === "APPROVED" ? manager.publicId : other.publicId);
  });

  it("can take down an approved review, but not without a reason", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const { load, row } = await writeReview(product);
    await approve(manager, row);
    expect((await reject(manager, await load(), " ")).status).toBe(400);
    expect((await reject(manager, await load())).body).toMatchObject({ status: "REJECTED", note: "Says it cures diabetes.", moderator: manager.name });
    expect((await shown(product)).data).toEqual([]);
  });

  it("lists waiting reviews first, finds words in the text and hides the email", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const approved = await writeReview(product, { text: "Approved early" });
    await approve(manager, approved.row);
    const waiting = await writeReview(product, { text: "Heals wounds overnight" });
    const list = async (query: string) => (await reader.client.get(`/v1/admin/reviews?${query}`)).body;
    const all = await list(`q=${encodeURIComponent(product.name)}`);
    expect(all.data.map(({ status }: { status: string }) => status)).toEqual(["PENDING", "APPROVED"]);
    expect(all.data[0].product).toEqual({ id: product.publicId, name: product.name });
    expect(JSON.stringify(all)).not.toContain(waiting.buyer.email);
    expect((await list("status=PENDING&q=overnight")).data.map(({ id }: { id: string }) => id)).toEqual([waiting.row.publicId]);
    expect((await list("status=REJECTED&q=overnight")).meta.total).toBe(0);
    expect((await approve(reader, waiting.row)).status).toBe(403);
  });
});
