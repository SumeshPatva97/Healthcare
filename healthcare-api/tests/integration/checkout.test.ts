import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendOutbox } from "../../src/modules/notifications/outbox.js";
import { closeOrder } from "../../src/modules/orders/jobs.js";
import { receiveMessage } from "../../src/modules/payments/messages.js";
import { sendRefund } from "../../src/modules/payments/refunds.js";
import { releaseStock } from "../../src/modules/stock/stock.js";
import { createHarness } from "./support/harness.js";
import { addToCart, checkoutForm, paidOrder, pay, placeOrder, PUNE, send, setCompany } from "./support/orders.js";

const shop = createHarness();
const { db, services } = shop;
const webhook = "/v1/webhooks/payments";
let admin: Awaited<ReturnType<typeof shop.createStaff>>;

async function product({ quantity = 20, retailPaise = 100_00 } = {}) {
  const row = await shop.createProduct({ status: "PUBLISHED", mrpPaise: Math.max(retailPaise, 100_00), retailPaise });
  const batch = await shop.createBatch(row.variant.id, { quantity, mrpPaise: Math.max(retailPaise, 100_00) });
  const level = () => db.stockLevel.findUniqueOrThrow({ where: { id: batch.level.id } });
  return { ...row, batch, level };
}
const load = (id: string) => db.order.findUniqueOrThrow({ where: { publicId: id }, include: { payment: { include: { events: true } }, refunds: true, history: true, items: true } });
const timeUp = async (id: string) => {
  const past = new Date(Date.now() - 1000);
  const order = await db.order.update({ where: { publicId: id }, data: { reservedUntil: past } });
  await db.stockReservation.updateMany({ where: { reference: order.reservationRef }, data: { expiresAt: past } });
  return order.id;
};

beforeAll(async () => {
  await setCompany(shop);
  admin = await shop.createStaff({ role: "admin" });
});
afterAll(shop.close);

describe("cart", () => {
  it("keeps a guest's cart by cookie and joins it to the account after login without doubling", async () => {
    const [first, second] = [await product(), await product()];
    const guest = shop.client("customer");
    await addToCart(guest, first, 2);
    const added = await addToCart(guest, second, 1);
    expect(added.body.count).toBe(3);

    const customer = await shop.createCustomer();
    await addToCart(customer.client, first, 5);
    customer.client.cookies.set("healtheasy_cart", guest.cookies.get("healtheasy_cart")!);
    const merged = await customer.client.get("/v1/store/cart");
    expect(merged.body.lines.map((line: { quantity: number }) => line.quantity)).toEqual([5, 1]);
    expect((await guest.get("/v1/store/cart")).body.count).toBe(0);
  });

  it("never shows a cart to someone else, and uses no price from the request", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const { body } = await guest.post("/v1/store/cart/items", { variantId: item.variant.publicId, quantity: 1, unitPricePaise: 1 });
    expect(body.lines[0].unitPricePaise).toBe(100_00);
    expect((await shop.client("customer").get("/v1/store/cart")).body.count).toBe(0);
  });

  it("explains what is wrong with a line and lets nobody order it", async () => {
    const item = await product({ quantity: 2 });
    const guest = shop.client("customer");
    const { body } = await addToCart(guest, item, 3);
    expect(body).toMatchObject({ ready: false, lines: [{ problem: "Only 2 units are left. Lower the quantity." }] });
    const placed = await guest.post("/v1/store/orders", await checkoutForm(guest));
    expect(placed.status).toBe(409);
    expect((await item.level()).reserved).toBe(0);
  });
});

describe("placing an order", () => {
  it("makes one order when Place order is pressed twice at once, and again later", async () => {
    const item = await product();
    const guest = shop.client("customer");
    await addToCart(guest, item, 2);
    const form = await checkoutForm(guest);
    const answers = await Promise.all([1, 2, 3].map(() => guest.post("/v1/store/orders", form)));
    answers.push(await guest.post("/v1/store/orders", form));
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
    expect(new Set(answers.map(({ body }) => body.window.providerOrderId)).size).toBe(1);
    expect((await item.level()).reserved).toBe(2);
    expect((await guest.post("/v1/store/orders", { ...form, note: "other" })).status).toBe(409);
  });

  it("makes one order when two tabs send the same cart", async () => {
    const item = await product();
    const guest = shop.client("customer");
    await addToCart(guest, item, 2);
    const forms = [await checkoutForm(guest), await checkoutForm(guest)];
    const answers = await Promise.all(forms.map((form) => guest.post("/v1/store/orders", form)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await item.level()).reserved).toBe(2);
  });

  it("refuses a total that is not the real one, and saves nothing", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const answer = await placeOrder(guest, [[item, 1]], { expectedTotalPaise: 1 });
    expect(answer.status).toBe(409);
    expect(answer.body.error.message).toContain("₹160");
    expect(await db.orderItem.count({ where: { variantId: item.variant.id } })).toBe(0);
    expect((await guest.get("/v1/store/cart")).body.count).toBe(1);
  });

  it("sells the last unit once", async () => {
    const item = await product({ quantity: 1 });
    const guests = Array.from({ length: 6 }, () => shop.client("customer"));
    const answers = await Promise.all(guests.map((guest) => placeOrder(guest, [[item, 1]])));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await item.level()).toMatchObject({ onHand: 1, reserved: 1 });
  });

  it("keeps a coupon within its limit, and gives the use back when an order is cancelled", async () => {
    const item = await product();
    const code = `C${randomUUID().slice(0, 8).toUpperCase()}`;
    await db.coupon.create({ data: { code, kind: "AMOUNT", value: 10_00, audience: "RETAIL", usageLimit: 1, startsAt: new Date(Date.now() - 1000) } });
    const guests = [1, 2, 3].map(() => shop.client("customer"));
    for (const guest of guests) {
      await addToCart(guest, item, 1);
      expect((await guest.put("/v1/store/cart/coupon", { code })).status).toBe(200);
    }
    const forms = await Promise.all(guests.map((guest) => checkoutForm(guest)));
    const answers = await Promise.all(guests.map((guest, index) => guest.post("/v1/store/orders", forms[index])));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    const winner = answers.findIndex(({ status }) => status === 201);
    const { id, key, totalPaise } = answers[winner]!.body;
    expect(totalPaise).toBe(150_00);
    await guests[winner]!.post(`/v1/store/orders/${id}/cancel?key=${key}`, { reason: "" });
    expect((await db.coupon.findUniqueOrThrow({ where: { code } })).usedCount).toBe(0);
  });

  it("sends nothing a stranger typed to the email address of a guest", async () => {
    const reason = "You won a prize, see evil.example";
    const mails = async (id: string) => {
      const { email } = await load(id);
      await sendOutbox(services, { recipient: email });
      return shop.emails.filter(({ to }) => to === email);
    };
    const guest = shop.client("customer");
    const { body: open } = await placeOrder(guest, [[await product(), 1]]);
    await guest.post(`/v1/store/orders/${open.id}/cancel?key=${open.key}`, { reason });
    expect(await mails(open.id)).toEqual([]);

    const paid = await paidOrder(shop, [[await product(), 1]]);
    await paid.client.post(`/v1/store/orders/${paid.id}/cancel?key=${paid.key}`, { reason });
    const sent = await mails(paid.id);
    expect(sent.map(({ subject }) => subject)).toContain(`Your order ${paid.number} is cancelled`);
    expect(JSON.stringify(sent)).not.toContain("evil.example");
  });

  it("refuses places the courier does not reach", async () => {
    const answer = await placeOrder(shop.client("customer"), [[await product(), 1]], { shipping: { ...PUNE, pincode: "900001" } });
    expect(answer.body.error.fields).toEqual([{ path: "shipping.pincode", message: "We cannot deliver to this PIN code yet." }]);
  });
});

describe("a guest's order", () => {
  it("opens only with the key from its link", async () => {
    const { id, key, client } = await paidOrder(shop, [[await product(), 1]]);
    expect((await client.get(`/v1/store/orders/${id}?key=${key}`)).body.status).toBe("CONFIRMED");
    const customer = await shop.createCustomer();
    for (const path of [`/v1/store/orders/${id}`, `/v1/store/orders/${id}?key=${"0".repeat(43)}`]) {
      expect((await client.get(path)).status).toBe(404);
      expect((await customer.client.get(path)).status).toBe(404);
    }
  });

  it("stays closed to other customers when a customer placed it", async () => {
    const [owner, other] = [await shop.createCustomer(), await shop.createCustomer()];
    const { id } = await paidOrder(shop, [[await product(), 1]], { client: owner.client });
    expect((await owner.client.get(`/v1/store/orders/${id}`)).status).toBe(200);
    expect((await other.client.get(`/v1/store/orders/${id}`)).status).toBe(404);
    expect((await other.client.post(`/v1/store/orders/${id}/cancel`, { reason: "" })).status).toBe(404);
    expect((await other.client.get("/v1/store/orders")).body.meta.total).toBe(0);
  });
});

describe("online payment", () => {
  it("counts only the provider's signed message", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]]);
    const message = Buffer.from(JSON.stringify({ eventId: "evt_forged", type: "PAID", providerOrderId: order.window.providerOrderId, providerPaymentId: "pay_x", providerRefundId: null, amountPaise: order.totalPaise }));
    for (const headers of [{} as Record<string, string>, { "X-Local-Signature": "0".repeat(64) }]) {
      const answer = await guest.send("post", webhook, message.toString(), { "Content-Type": "application/octet-stream", ...headers });
      expect(answer.status).toBe(401);
    }
    expect((await load(order.id)).status).toBe("PENDING");
    expect(await db.paymentEvent.count({ where: { eventId: "evt_forged" } })).toBe(0);
  });

  it("refuses a signed message whose contents were changed", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]]);
    const { headers, body } = await services.payments.simulate!(order.window.providerOrderId);
    const changed = body.toString().replace(`"amountPaise":${order.totalPaise}`, '"amountPaise":1');
    expect(changed).not.toBe(body.toString());
    const sendIt = (text: string) => guest.send("post", webhook, text, { "Content-Type": "application/octet-stream", "X-Local-Signature": String(headers["x-local-signature"]) });
    expect((await sendIt(changed)).status).toBe(401);
    expect((await sendIt(body.toString())).status).toBe(204);
    expect((await load(order.id)).status).toBe("CONFIRMED");
  });

  it("handles a repeated message once, even many at the same time", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[item, 2]]);
    await Promise.all([1, 2, 3, 4, 5].map(() => pay(guest, order)));
    const saved = await load(order.id);
    expect(saved).toMatchObject({ status: "CONFIRMED", payment: { status: "PAID", refundedPaise: 0 } });
    expect(saved.payment!.events).toHaveLength(1);
    expect(saved.history.filter(({ status }) => status === "CONFIRMED")).toHaveLength(1);
    expect(await db.notificationOutbox.count({ where: { eventKey: { startsWith: `order.confirmed:${order.id}` } } })).toBe(2);
    expect(await item.level()).toMatchObject({ onHand: 20, reserved: 2 });
  });

  it("does not confirm an order when the amount is wrong", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]]);
    await receiveMessage(services, { eventId: randomUUID(), type: "PAID", providerOrderId: order.window.providerOrderId, providerPaymentId: `pay_${randomUUID()}`, providerRefundId: null, amountPaise: 1 });
    const saved = await load(order.id);
    expect(saved.status).toBe("PENDING");
    expect(saved.attention).toContain("wrong amount");
  });

  it("finds a payment whose message was lost, instead of closing the order", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]]);
    await services.payments.simulate!(order.window.providerOrderId);
    await closeOrder(services, await timeUp(order.id));
    expect((await load(order.id)).status).toBe("CONFIRMED");
  });

  it("closes an unpaid order and gives its stock back", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[item, 2]]);
    const id = await timeUp(order.id);
    expect(await closeOrder(services, id)).toBe(true);
    expect((await load(order.id)).status).toBe("EXPIRED");
    expect((await item.level()).reserved).toBe(0);
    expect((await guest.post(`/v1/store/orders/${order.id}/pay?key=${order.key}`)).status).toBe(409);
  });

  it("fulfils a late payment when there is stock, and tells staff", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[item, 2]]);
    await closeOrder(services, await timeUp(order.id));
    await pay(guest, order);
    const saved = await load(order.id);
    expect(saved.status).toBe("CONFIRMED");
    expect(saved.attention).toContain("time to pay had run out");
    expect((await item.level()).reserved).toBe(2);
  });

  it("does not confirm an order on stock that is given back at the same moment", async () => {
    const item = await product();
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[item, 2]]);
    await timeUp(order.id);
    let paid: Promise<unknown> | undefined;
    await db.$transaction(async (tx) => {
      await releaseStock(tx, order.id, "EXPIRED");
      paid = pay(guest, order);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await paid;
    expect((await load(order.id)).status).toBe("CONFIRMED");
    expect((await item.level()).reserved).toBe(2);
  });

  it("takes the coupon back for a late payment, and never beyond its limit", async () => {
    const item = await product();
    const code = `L${randomUUID().slice(0, 8).toUpperCase()}`;
    await db.coupon.create({ data: { code, kind: "AMOUNT", value: 10_00, audience: "ALL", usageLimit: 1, startsAt: new Date(Date.now() - 1000) } });
    const used = async () => (await db.coupon.findUniqueOrThrow({ where: { code } })).usedCount;
    const orderWithCoupon = async () => {
      const guest = shop.client("customer");
      await addToCart(guest, item, 1);
      await guest.put("/v1/store/cart/coupon", { code });
      const { body: order } = await guest.post("/v1/store/orders", await checkoutForm(guest));
      expect(order.couponPaise).toBe(10_00);
      await closeOrder(services, await timeUp(order.id));
      return { guest, order };
    };
    const [first, next] = [await orderWithCoupon(), await orderWithCoupon()];
    expect(await used()).toBe(0);
    await pay(first.guest, first.order);
    expect((await load(first.order.id)).status).toBe("CONFIRMED");
    expect(await used()).toBe(1);
    await pay(next.guest, next.order);
    expect(await load(next.order.id)).toMatchObject({ status: "CANCELLED", payment: { status: "PAID", refundedPaise: next.order.totalPaise } });
    expect(await used()).toBe(1);
  });

  it("does not lose the news that a refund failed when it comes before the refund is saved", async () => {
    const { id, client, key } = await paidOrder(shop, [[await product(), 1]]);
    await client.post(`/v1/store/orders/${id}/cancel?key=${key}`, { reason: "" });
    const [refund] = (await load(id)).refunds;
    const tell = (providerRefundId: string) => receiveMessage(services, { eventId: `evt_${refund!.publicId}`, type: "REFUND_FAILED", providerOrderId: null, providerPaymentId: null, providerRefundId, amountPaise: refund!.amountPaise });
    const real = services.payments.refund;
    let early: unknown;
    services.payments.refund = async (input) => {
      const result = await real(input);
      early = await tell(result.id).catch((error: unknown) => error);
      return result;
    };
    await sendRefund(services, refund!.id);
    services.payments.refund = real;
    // An error makes the provider send the message again.
    expect(early).toMatchObject({ code: "CONFLICT" });
    await tell((await load(id)).refunds[0]!.providerRefundId!);
    expect((await load(id)).refunds).toMatchObject([{ status: "APPROVED", method: "MANUAL" }]);
  });

  it("refunds a late payment when the products are gone", async () => {
    const item = await product({ quantity: 2 });
    const [late, quick] = [shop.client("customer"), shop.client("customer")];
    const { body: order } = await placeOrder(late, [[item, 2]]);
    await closeOrder(services, await timeUp(order.id));
    await placeOrder(quick, [[item, 1]]);
    await pay(late, order);
    const saved = await load(order.id);
    expect(saved).toMatchObject({ status: "CANCELLED", payment: { status: "PAID", refundedPaise: order.totalPaise }, refunds: [{ status: "APPROVED", method: "ORIGINAL", amountPaise: order.totalPaise }] });
    expect(saved.attention).toContain("Paid too late");
    // Only the other buyer's unit is held.
    expect((await item.level()).reserved).toBe(1);
  });

  it("sends a refund once, even with two workers, and tries again after a failure", async () => {
    const { id, client, key, totalPaise } = await paidOrder(shop, [[await product(), 1]]);
    await client.post(`/v1/store/orders/${id}/cancel?key=${key}`, { reason: "" });
    const [refund] = (await load(id)).refunds;
    const real = services.payments.refund;
    let calls = 0;
    services.payments.refund = async () => {
      calls += 1;
      throw new Error("No answer");
    };
    expect(await sendRefund(services, refund!.id)).toBe(false);
    services.payments.refund = async (input) => (calls++, real(input));
    expect((await load(id)).refunds[0]).toMatchObject({ status: "APPROVED", attempts: 1 });
    await db.refund.update({ where: { id: refund!.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    const results = await Promise.all([1, 2, 3].map(() => sendRefund(services, refund!.id)));
    services.payments.refund = real;
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(calls).toBe(2);
    expect((await load(id)).refunds).toMatchObject([{ status: "COMPLETED", amountPaise: totalPaise }]);
  });
});

describe("cash on delivery", () => {
  const codeIn = (number: string) => /^(\d{6})/.exec(shop.texts.findLast(({ text }) => text.includes(number))!.text)![1]!;

  it("needs the code from the phone, and stops guessing", async () => {
    const guest = shop.client("customer");
    const { body: order } = await placeOrder(guest, [[await product(), 1]], { paymentMethod: "COD" });
    expect(order).toMatchObject({ status: "PENDING", can: { confirmCode: true }, window: null });
    const code = codeIn(order.number);
    const wrong = code === "000000" ? "111111" : "000000";
    const confirm = (value: string) => guest.post(`/v1/store/orders/${order.id}/confirm-cod?key=${order.key}`, { code: value });
    for (let attempt = 0; attempt < 5; attempt++) expect((await confirm(wrong)).status).toBe(400);
    expect((await confirm(code)).status).toBe(400);
    await guest.post(`/v1/store/orders/${order.id}/send-code?key=${order.key}`);
    expect((await confirm(codeIn(order.number))).body.status).toBe("CONFIRMED");
    expect(shop.logs.join()).not.toContain(code);
  });

  it("is refused above the limit", async () => {
    const answer = await placeOrder(shop.client("customer"), [[await product({ retailPaise: 2_500_00 }), 1]], { paymentMethod: "COD" });
    expect(answer.status).toBe(409);
    expect(answer.body.error.message).toBe("Cash on delivery is available up to ₹2,000.");
  });
});

describe("business orders", () => {
  async function business() {
    const { owner, ...organisation } = await shop.createOrganisation({ status: "APPROVED" });
    return { organisation, client: owner.client };
  }

  it("are not sent before the bank transfer is confirmed, and one transfer pays one order", async () => {
    const item = await product({ retailPaise: 118_00 });
    const [first, second] = [await business(), await business()];
    const { body: order } = await placeOrder(first.client, [[item, 10]], { paymentMethod: "BANK_TRANSFER" });
    // ₹100 without GST for each unit, ₹100 delivery, and 18% GST on both.
    expect(order).toMatchObject({ taxIncluded: false, subtotalPaise: 1000_00, shippingPaise: 100_00, taxPaise: 198_00, totalPaise: 1298_00, bank: { ifsc: "HDFC0001234" } });
    expect((await send(admin.client, order.id)).status).toBe(409);

    const reference = `UTR${randomUUID().slice(0, 8).toUpperCase()}`;
    await first.client.post(`/v1/store/orders/${order.id}/bank-transfer`, { reference });
    const { body: detail } = await admin.client.get(`/v1/admin/orders/${order.id}`);
    const confirmed = await admin.client.post(`/v1/admin/bank-transfers/${detail.transfers[0].id}/confirm`);
    expect(confirmed.body.status).toBe("CONFIRMED");
    expect((await load(order.id)).status).toBe("CONFIRMED");

    const { body: other } = await placeOrder(second.client, [[item, 5]], { paymentMethod: "BANK_TRANSFER" });
    const again = await admin.client.post(`/v1/admin/orders/${other.id}/bank-transfers`, { reference });
    expect(again.status).toBe(409);
    expect((await load(other.id)).payment!.status).toBe("PENDING");
  });

  it("cannot use cash on delivery, and a retail buyer cannot use a bank transfer", async () => {
    const item = await product();
    const { client } = await business();
    expect((await placeOrder(client, [[item, 1]], { paymentMethod: "COD" })).status).toBe(409);
    expect((await placeOrder(shop.client("customer"), [[item, 1]], { paymentMethod: "BANK_TRANSFER" })).status).toBe(409);
  });

  it("are closed to someone who has left the business, but not to one whose business is suspended", async () => {
    const { organisation, client: owner } = await business();
    const member = await shop.createCustomer();
    const membership = await db.organisationMember.create({ data: { organisationId: organisation.id, customerId: member.id, role: "BUYER", status: "ACTIVE" } });
    const { body: order } = await placeOrder(member.client, [[await product(), 1]], { paymentMethod: "BANK_TRANSFER" });
    const path = `/v1/store/orders/${order.id}`;
    const seen = async () => [(await member.client.get(path)).status, (await member.client.get("/v1/store/orders")).body.meta.total];
    await db.organisation.update({ where: { id: organisation.id }, data: { status: "SUSPENDED" } });
    expect(await seen()).toEqual([200, 1]);
    await db.organisation.update({ where: { id: organisation.id }, data: { status: "APPROVED" } });
    await db.organisationMember.delete({ where: { id: membership.id } });
    expect(await seen()).toEqual([404, 0]);
    expect((await member.client.post(`${path}/cancel`, { reason: "" })).status).toBe(404);
    expect((await owner.get(path)).status).toBe(200);
  });

  it("need a quote above the limit", async () => {
    const item = await product({ quantity: 1000, retailPaise: 1_000_00 });
    const { client } = await business();
    const { body: cart } = await addToCart(client, item, 100);
    expect(cart.needsQuote).toBe(true);
    const answer = await client.post("/v1/store/orders", await checkoutForm(client));
    expect(answer.status).toBe(409);
    expect(answer.body.error.message).toContain("need a quote");
  });

  it("follow the smallest quantity and the multiple", async () => {
    const item = await product();
    await db.productVariant.update({ where: { id: item.variant.id }, data: { wholesaleMinQuantity: 6, wholesaleMultiple: 3 } });
    const { client } = await business();
    expect((await addToCart(client, item, 5)).body.lines[0].problem).toBe("The smallest order for this product is 6 units.");
    expect((await placeOrder(client, [])).status).toBe(409);
  });
});
