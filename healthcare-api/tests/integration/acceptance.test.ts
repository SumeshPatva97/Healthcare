import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sha256 } from "../../src/lib/crypto.js";
import { addDays, indiaDate } from "../../src/lib/dates.js";
import { sendOutbox } from "../../src/modules/notifications/outbox.js";
import { gstinCheckDigit } from "../../src/modules/organisations/gstin.js";
import { closeOrder } from "../../src/modules/orders/jobs.js";
import { sendRefund } from "../../src/modules/payments/refunds.js";
import { createHarness, linkToken, PASSWORD } from "./support/harness.js";
import { addToCart, deliver, deliveredOrder, paidOrder, placeOrder, PUNE, send, setCompany } from "./support/orders.js";

/** Release 1 acceptance criteria that the tests of the modules do not cover in full. docs/TEST_REPORT.md refers to these. */
const h = createHarness();
const { db } = h;
type Client = ReturnType<typeof h.client>;
let admin: Awaited<ReturnType<typeof h.createStaff>>;
beforeAll(async () => {
  await setCompany(h);
  admin = await h.createStaff({ role: "admin" });
});
afterAll(h.close);

async function product({ quantity = 20, retailPaise = 118_00 } = {}) {
  const row = await h.createProduct({ status: "PUBLISHED", mrpPaise: retailPaise, retailPaise });
  const batch = await h.createBatch(row.variant.id, { quantity, mrpPaise: retailPaise });
  return { ...row, batch };
}
const adminOrder = async (id: string) => (await admin.client.get(`/v1/admin/orders/${id}`)).body;

describe("accounts", () => {
  it("show business prices in lists, cart and checkout from approval until suspension, and never before", async () => {
    const item = await product();
    const wholesale = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "WHOLESALE" } });
    await db.priceListItem.create({ data: { priceListId: wholesale.id, variantId: item.variant.id, minQuantity: 1, pricePaise: 61_23 } });
    const start = `27${Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("")}${String(Math.floor(Math.random() * 9000) + 1000)}F1Z`;
    const gstin = start + gstinCheckDigit(start);
    const { owner, publicId, legalName } = await h.createOrganisation({ gstin });
    await addToCart(owner.client, item);
    const seen = async () => {
      const bodies = [
        (await owner.client.get(`/v1/store/products?ids=${item.publicId}`)).body,
        (await owner.client.get(`/v1/store/products/${item.slug}`)).body,
        (await owner.client.get("/v1/store/cart")).body,
        (await owner.client.post("/v1/store/checkout/preview", { shipping: PUNE })).body,
      ];
      expect(JSON.stringify(bodies[3])).toContain("totalPaise");
      return bodies.map((body) => JSON.stringify(body).match(/:6123\b/) !== null);
    };
    const [none, all] = [Array(4).fill(false), Array(4).fill(true)];
    const decide = (step: string, body: object) => admin.client.post(`/v1/admin/organisations/${publicId}/${step}`, body);
    expect(await seen()).toEqual(none);

    expect((await decide("request-information", { note: "Please send a clearer certificate" })).body.status).toBe("INFO_REQUESTED");
    await sendOutbox(h.services, { recipient: owner.email });
    expect(h.lastEmailTo(owner.email)?.text).toContain("Please send a clearer certificate");
    expect(await seen()).toEqual(none);
    const application = { legalName, gstin, businessType: "RETAILER", contactName: "Asha Rao", contactPhone: "9876543210" };
    expect((await owner.client.post(`/v1/store/business-applications/${publicId}/resubmit`, application)).body.status).toBe("SUBMITTED");
    expect(await seen()).toEqual(none);

    const { version } = (await admin.client.get(`/v1/admin/organisations/${publicId}`)).body;
    expect((await decide("approve", { version })).body.status).toBe("APPROVED");
    expect(await seen()).toEqual(all);
    expect((await decide("suspend", { note: "Papers expired" })).body.status).toBe("SUSPENDED");
    expect(await seen()).toEqual(none);
  });

  it("can be used again when the block after too many mistakes is over", async () => {
    const { email } = await h.createCustomer();
    const client = h.client("customer");
    const since = new Date();
    for (let attempt = 0; attempt < 5; attempt++) await client.post("/v1/store/auth/login", { email, password: "wrong password" });
    expect((await client.post("/v1/store/auth/login", { email, password: PASSWORD })).status).toBe(429);
    const keyHash = sha256(`customer:password:${email}`);
    const row = await db.loginThrottle.findUniqueOrThrow({ where: { keyHash } });
    expect(row.blockedUntil!.getTime() - since.getTime()).toBeLessThan(2 * 60_000);
    await db.loginThrottle.update({ where: { keyHash }, data: { blockedUntil: new Date(Date.now() - 1000) } });
    expect((await client.post("/v1/store/auth/login", { email, password: PASSWORD })).status).toBe(200);
  });
});

describe("catalogue", () => {
  it.each([
    ["food", ["allergens", "storage", "bestBefore", "licenceNumber", "ingredients", "nutrients", "FSSAI_LICENCE", "LABEL_ARTWORK"]],
    ["supplement", ["usage", "warnings", "allergens", "storage", "bestBefore", "servingSize", "licenceNumber", "ingredients", "nutrients", "FSSAI_LICENCE", "LAB_REPORT", "LABEL_ARTWORK"]],
    ["ayurvedic", ["usage", "warnings", "storage", "bestBefore", "licenceNumber", "ingredients", "AYUSH_LICENCE", "LABEL_ARTWORK"]],
    ["wellness", ["usage", "warnings", "LABEL_ARTWORK"]],
  ])("does not publish a %s product before its own list of details is complete", async (classKey, own) => {
    const { brand } = await h.createProduct();
    const { body: draft } = await admin.client.post("/v1/admin/products", { name: `New ${classKey}`, brandId: brand.publicId, classKey });
    const general = ["description", "categories", "images", "taxClass", "manufacturer", "countryOfOrigin", "variants", "scheduleE1"];
    expect(draft.missing.map(({ key }: { key: string }) => key).sort()).toEqual([...general, ...own].sort());
    expect((await admin.client.post(`/v1/admin/products/${draft.id}/submit`, { version: draft.version })).status).toBe(409);
  });

  it("cannot hold one SKU or barcode twice, even when the application is bypassed", async () => {
    const [first, second] = [await h.createProduct(), await h.createProduct()];
    const barcode = `9${String(Date.now()).slice(-12)}`;
    await db.productVariant.update({ where: { id: first.variant.id }, data: { barcode } });
    const twice = { code: "P2002" };
    await expect(db.productVariant.update({ where: { id: second.variant.id }, data: { sku: first.variant.sku } })).rejects.toMatchObject(twice);
    await expect(db.productVariant.update({ where: { id: second.variant.id }, data: { barcode } })).rejects.toMatchObject(twice);
  });

  it("keeps a product in past orders after it was archived", async () => {
    const item = await product();
    const order = await deliveredOrder(h, admin.client, [[item, 1]]);
    expect((await admin.client.post(`/v1/admin/products/${item.publicId}/archive`, { version: item.version })).status).toBe(200);
    expect((await order.client.get(`/v1/store/products/${item.slug}`)).status).toBe(404);
    expect((await order.client.get(`/v1/store/orders/${order.id}?key=${order.key}`)).body.items).toMatchObject([{ product: { name: item.name }, quantity: 1 }]);
    expect((await adminOrder(order.id)).items).toMatchObject([{ product: { name: item.name } }]);
    expect((await order.client.get(`/v1/store/orders/${order.id}/invoice?key=${order.key}`)).status).toBe(200);
  });

  it("marks brands as own or third-party, and lets variants differ in attributes", async () => {
    const mark = randomUUID().slice(0, 8);
    const { body: brand } = await admin.client.post("/v1/admin/brands", { name: `Partner ${mark}`, slug: `partner-${mark}`, ownership: "THIRD_PARTY" });
    expect(brand.ownership).toBe("THIRD_PARTY");
    const { body: attribute } = await admin.client.post("/v1/admin/attributes", { name: `Flavour ${mark}` });
    const { body: filled } = await admin.client.post(`/v1/admin/attributes/${attribute.id}/values`, { value: "Mango" });
    expect((await admin.client.post(`/v1/admin/attributes/${attribute.id}/values`, { value: "Mango" })).status).toBe(400);
    const item = await product();
    const changed = await admin.client.post(`/v1/admin/products/${item.publicId}/variants`, {
      sku: `MANGO-${mark}`, barcode: null, name: "Mango", netQuantity: "1 unit", weightGrams: 100, mrpPaise: 100_00, wholesaleMinQuantity: 1, wholesaleMultiple: 1, lowStockLevel: 5,
      attributeValueIds: [filled.values[0].id],
    });
    expect(changed.status).toBe(201);
    const retail = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "RETAIL" } });
    const added = await db.productVariant.findUniqueOrThrow({ where: { sku: `MANGO-${mark.toUpperCase()}` } });
    await admin.client.put(`/v1/admin/price-lists/${retail.publicId}/prices/${added.publicId}`, { breaks: [{ minQuantity: 1, pricePaise: 90_00 }] });
    const { body: page } = await h.client("customer").get(`/v1/store/products/${item.slug}`);
    expect(page.variants.find(({ id }: { id: string }) => id === added.publicId).attributes).toEqual([{ name: `Flavour ${mark}`, value: "Mango" }]);
  });

  it("shows buyers what the law asks for on a product page", async () => {
    const item = await product();
    const details = { allergens: "Contains nuts", storage: "Keep dry", bestBefore: "12 months", servingSize: "30 g", licenceNumber: "10012345678901" };
    await db.product.update({
      where: { id: item.id },
      data: { compliance: { update: details }, nutrients: { create: { name: "Protein", per100: "75 g", perServing: "22 g", position: 0 } }, ingredients: { create: { name: "Whey", quantity: "80 g", position: 0 } } },
    });
    expect((await h.client("customer").get(`/v1/store/products/${item.slug}`)).body).toMatchObject({
      details: { ...details, usage: "Use as directed.", warnings: "Keep away from children.", manufacturerName: "Maker", manufacturerAddress: "Pune", countryOfOrigin: "IN" },
      nutrients: [{ name: "Protein", per100: "75 g", perServing: "22 g" }],
      ingredients: [{ name: "Whey", quantity: "80 g" }],
      classification: { key: "wellness" },
      variants: [{ netQuantity: "1 unit", price: { mrpPaise: 118_00, taxIncluded: true } }],
    });
  });
});

describe("prices and stock", () => {
  it("a new price or GST rate changes neither an open order nor its invoice", async () => {
    const item = await product();
    const order = await paidOrder(h, [[item, 2]]);
    const retail = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "RETAIL" } });
    expect((await admin.client.put(`/v1/admin/price-lists/${retail.publicId}/prices/${item.variant.publicId}`, { breaks: [{ minQuantity: 1, pricePaise: 50_00 }] })).status).toBe(200);
    await db.taxRate.updateMany({ where: { taxClassId: item.taxClass.id }, data: { rateBasisPoints: 500 } });
    const fresh = await h.client("customer").get(`/v1/store/products/${item.slug}`);
    expect(fresh.body.variants[0].price).toMatchObject({ pricePaise: 50_00, taxRateBasisPoints: 500 });

    expect((await send(admin.client, order.id)).status).toBe(200);
    const saved = await db.order.findUniqueOrThrow({ where: { publicId: order.id }, include: { items: true, invoice: { include: { lines: true } } } });
    expect(saved.totalPaise).toBe(order.totalPaise);
    expect(saved.items).toMatchObject([{ totalPaise: 236_00, taxPaise: 36_00 }]);
    expect(saved.invoice).toMatchObject({ totalPaise: order.totalPaise });
    expect(saved.invoice!.lines[0]).toMatchObject({ taxablePaise: 200_00 });
  });

  it("a batch that came too close to its expiry date, or was recalled, after the order cannot be sent", async () => {
    const today = indiaDate();
    const [late, recalled] = [await product(), await product()];
    const orders = [await paidOrder(h, [[late, 1]]), await paidOrder(h, [[recalled, 1]])];
    await db.batch.update({ where: { id: late.batch.id }, data: { expiresOn: addDays(today, 5), sellUntil: addDays(today, -1) } });
    expect((await admin.client.post("/v1/admin/recalls", { batchId: recalled.batch.publicId, reason: "Lab result" })).status).toBe(201);
    for (const [index, problem] of ["This batch is too close to its expiry date.", "This batch was recalled."].entries()) {
      const { id } = orders[index]!;
      expect(await adminOrder(id)).toMatchObject({ can: { dispatch: false }, picking: [{ problem }] });
      const answer = await send(admin.client, id);
      expect([answer.status, answer.body.error.message]).toEqual([409, expect.stringContaining(problem)]);
      expect(await db.order.findUniqueOrThrow({ where: { publicId: id }, include: { shipments: true, invoice: true } })).toMatchObject({ status: "CONFIRMED", shipments: [], invoice: null });
    }
    const recall = await db.recall.findFirstOrThrow({ where: { batchId: recalled.batch.id } });
    const { email, phone } = await db.order.findUniqueOrThrow({ where: { publicId: orders[1]!.id } });
    expect((await admin.client.get(`/v1/admin/recalls/${recall.publicId}/orders`)).body.data).toMatchObject([{ id: orders[1]!.id, buyer: PUNE.name, email, phone, sent: false, quantity: 1 }]);
  });
});

describe("orders", () => {
  it("of a business are not sent before the online payment arrived", async () => {
    const { owner } = await h.createOrganisation({ status: "APPROVED" });
    const { body: order } = await placeOrder(owner.client, [[await product(), 1]]);
    expect((await send(admin.client, order.id)).status).toBe(409);
    expect(await db.order.findUniqueOrThrow({ where: { publicId: order.id }, include: { shipments: true } })).toMatchObject({ status: "PENDING", shipments: [] });
  });

  it("refuse every step that does not fit their status", async () => {
    const item = await product();
    const place = async () => (await placeOrder(h.client("customer"), [[item, 1]])).body.id as string;
    const paid = async () => (await paidOrder(h, [[item, 1]])).id;
    const steps: Record<string, (client: Client, id: string) => Promise<{ status: number }>> = {
      dispatch: send,
      deliver,
      cancel: (client, id) => client.post(`/v1/admin/orders/${id}/cancel`, { reason: "Test" }),
      undelivered: async (client, id) => {
        const { items } = await adminOrder(id);
        return client.post(`/v1/admin/orders/${id}/undelivered`, { items: [{ itemId: items[0].id, sellable: 1, discarded: 0 }] });
      },
    };
    const [pending, expired, cancelled, sent, back] = [await place(), await place(), await paid(), await paid(), await paid()];
    const row = await db.order.update({ where: { publicId: expired }, data: { reservedUntil: new Date(Date.now() - 1000) } });
    expect(await closeOrder(h.services, row.id)).toBe(true);
    await steps.cancel!(admin.client, cancelled);
    await send(admin.client, sent);
    await send(admin.client, back);
    expect((await steps.undelivered!(admin.client, back)).status).toBe(200);

    const refused: [string, string, string[]][] = [
      [pending, "PENDING", ["dispatch", "deliver", "undelivered"]],
      [expired, "EXPIRED", ["dispatch", "deliver", "undelivered"]],
      [cancelled, "CANCELLED", ["dispatch", "deliver", "cancel", "undelivered"]],
      [sent, "DISPATCHED", ["dispatch", "cancel"]],
      [back, "UNDELIVERED", ["dispatch", "deliver", "cancel", "undelivered"]],
    ];
    for (const [id, status, names] of refused) {
      for (const name of names) expect([status, name, (await steps[name]!(admin.client, id)).status]).toEqual([status, name, 409]);
      expect((await adminOrder(id)).status).toBe(status);
    }
  });

  it("send no money back while a refund waits for approval", async () => {
    const order = await deliveredOrder(h, admin.client, [[await product({ retailPaise: 3000_00 }), 1]]);
    const { body: refund } = await admin.client.post(`/v1/admin/orders/${order.id}/refunds`, { reason: "Damaged in transit", amountPaise: 2500_00 });
    expect(refund.status).toBe("REQUESTED");
    const { id } = await db.refund.findUniqueOrThrow({ where: { publicId: refund.id } });
    const { refund: pay } = h.services.payments;
    let calls = 0;
    h.services.payments.refund = async (input) => (calls++, pay(input));
    try {
      expect(await sendRefund(h.services, id)).toBe(false);
      expect(calls).toBe(0);
      const second = await h.createStaff({ role: "admin" });
      expect((await second.client.post(`/v1/admin/refunds/${refund.id}/approve`, { note: "" })).status).toBe(200);
      await sendRefund(h.services, id);
      expect(calls).toBe(1);
    } finally {
      h.services.payments.refund = pay;
    }
  });

  it("can go with a courier that staff booked by hand", async () => {
    const order = await paidOrder(h, [[await product(), 1]]);
    const path = `/v1/admin/orders/${order.id}/dispatch`;
    const booking = { courier: false, courierName: "Local Courier", trackingNumber: "LC-1", trackingUrl: "https://courier.example/LC-1" };
    expect((await admin.client.post(path, { ...booking, trackingUrl: "javascript:alert(1)" })).status).toBe(400);
    expect((await admin.client.post(path, booking)).status).toBe(200);
    const { body } = await order.client.get(`/v1/store/orders/${order.id}?key=${order.key}`);
    expect(body).toMatchObject({ status: "DISPATCHED", shipments: [{ courierName: "Local Courier", trackingNumber: "LC-1", trackingUrl: booking.trackingUrl }] });
  });

  it("can be found, filtered and given notes by staff", async () => {
    const order = await paidOrder(h, [[await product(), 1]]);
    const find = async (query: string) => (await admin.client.get(`/v1/admin/orders?q=${order.number}&${query}`)).body.data.map(({ id }: { id: string }) => id);
    for (const query of ["", "status=CONFIRMED", "method=ONLINE", "business=false", "assigned=none"]) expect([query, await find(query)]).toEqual([query, [order.id]]);
    for (const query of ["status=DELIVERED", "method=COD", "business=true", "assigned=me"]) expect([query, await find(query)]).toEqual([query, []]);
    await admin.client.post(`/v1/admin/orders/${order.id}/notes`, { body: "Call before delivery" });
    expect((await adminOrder(order.id)).notes).toMatchObject([{ body: "Call before delivery", by: admin.name }]);
    expect(JSON.stringify((await order.client.get(`/v1/store/orders/${order.id}?key=${order.key}`)).body)).not.toContain("Call before delivery");
  });
});

describe("website content", () => {
  it("shows a new home page, menu, FAQ and popup without a deployment", async () => {
    const manager = await h.createStaff({ role: "manager", modules: ["cms"] });
    const visitor = h.client("customer");
    const mark = randomUUID();
    const home = await db.page.findUniqueOrThrow({ where: { slug: "home" } });
    const path = `/v1/admin/pages/${home.publicId}`;
    const { body: page } = await manager.client.get(path);
    const { body: draft } = await manager.client.put(path, { title: "Home", excerpt: null, seoTitle: null, seoDescription: null, seoImageId: null, canonical: null, noindex: false, schemaMarkup: null, coverId: null, blocks: [{ type: "text", text: mark }], basedOn: page.latest.number });
    await manager.client.post(`${path}/publish`, { number: draft.latest.number });
    expect((await visitor.get("/v1/store/content/pages/home")).body.blocks).toEqual([{ type: "text", text: mark }]);

    const faq = { topic: "Delivery", question: `When? ${mark}`, answer: "In a few days.", position: 0, published: false };
    const { body: saved } = await manager.client.post("/v1/admin/faqs", faq);
    const faqs = async () => JSON.stringify((await visitor.get("/v1/store/content/faqs")).body);
    expect(await faqs()).not.toContain(mark);
    expect((await manager.client.put(`/v1/admin/faqs/${saved.id}`, { ...faq, published: true })).status).toBe(200);
    expect(await faqs()).toContain(mark);

    const popup = { title: `Offer ${mark}`, text: "Today only", linkLabel: null, href: null, published: true, startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: null };
    const { body: shown } = await manager.client.post("/v1/admin/popups", popup);
    const layout = async () => JSON.stringify((await visitor.get("/v1/store/content/layout")).body);
    expect(await layout()).not.toContain(mark);
    await manager.client.put(`/v1/admin/popups/${shown.id}`, { ...popup, startsAt: null });
    expect(await layout()).toContain(mark);
    await manager.client.delete(`/v1/admin/popups/${shown.id}`);
    expect(await layout()).not.toContain(mark);
  });
});

describe("messages and logs", () => {
  it("an enquiry is kept when the email cannot be sent", async () => {
    const email = `enquiry-${randomUUID()}@shop.test`;
    const ask = (message: string) => h.client("customer").post("/v1/store/enquiries", { kind: "CONTACT", name: "Asha", email, phone: null, message, productId: null, website: "" });
    await ask("Hello");
    // The person who looks after a lead gets an email about every new message.
    const lead = await db.lead.update({ where: { id: (await db.lead.findFirstOrThrow({ where: { email } })).id }, data: { assignedStaffId: admin.id } });
    const working = h.services.messenger;
    h.services.messenger = { ...working, email: () => Promise.reject(new Error("Provider is down")) };
    try {
      expect((await ask("Second question")).status).toBe(202);
      const mine = { recipient: admin.email, eventKey: { contains: lead.publicId } };
      expect(await sendOutbox(h.services, mine)).toEqual({ sent: 0, failed: 1 });
      expect(await db.leadActivity.count({ where: { leadId: lead.id, body: { in: ["Hello", "Second question"] } } })).toBe(2);
      expect(await db.notificationOutbox.findFirstOrThrow({ where: mine })).toMatchObject({ status: "PENDING", attempts: 1 });
    } finally {
      h.services.messenger = working;
    }
  });

  it("the log and the audit history hold no codes, links or signatures", async () => {
    const { client, email, publicId } = await h.createCustomer();
    const number = `97${String(Date.now()).slice(-8)}`;
    await client.patch("/v1/store/account", { phone: number });
    await client.post("/v1/store/account/phone/send-code");
    const phoneCode = /^\d{6}/.exec(h.texts.findLast(({ to }) => to === `+91${number}`)!.text)![0];
    await client.post("/v1/store/account/phone/verify", { code: phoneCode });
    await client.post("/v1/store/auth/forgot-password", { email });
    const token = linkToken(h.lastEmailTo(email));
    expect(token).not.toBe("");
    await h.client("customer").post("/v1/store/auth/reset-password", { token, password: "another long password" });

    const signature = "f".repeat(64);
    await h.client("customer").send("post", "/v1/webhooks/payments", Buffer.from("{}"), { "Content-Type": "application/json", "x-local-signature": signature });
    const staff = await h.createStaff({ role: "admin" });
    const login = h.client("staff");
    await login.post("/v1/admin/auth/login", { email: staff.email, password: PASSWORD });
    const twoFactorCode = h.codeFor(staff.secret);
    expect((await login.post("/v1/admin/auth/two-factor", { code: twoFactorCode })).status).toBeLessThan(300);

    const history = [...(await h.audit(publicId)), ...(await h.audit(staff.publicId))].map(({ action, changes }) => ({ action, changes }));
    expect(history.length).toBeGreaterThan(0);
    const written = h.logs.join("") + JSON.stringify(history);
    // Six digits can appear in a longer number by chance.
    for (const code of [phoneCode, twoFactorCode]) expect(written).not.toMatch(new RegExp(`(?<![\\d.-])${code}(?!\\d)`));
    for (const secret of [token, signature, PASSWORD, "another long password", staff.secret, ...login.cookies.values()]) expect(written).not.toContain(secret);
  });
});
