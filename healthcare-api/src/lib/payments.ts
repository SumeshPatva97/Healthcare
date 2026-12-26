import type { IncomingHttpHeaders } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomToken, safeEqual, type Keys } from "./crypto.js";

/** A message from the provider whose signature has been checked. */
export type PaymentMessage = {
  /** The provider's own ID. A repeated message has the same one. */
  eventId: string;
  type: "PAID" | "REFUND_FAILED" | "OTHER";
  providerOrderId: string | null;
  providerPaymentId: string | null;
  providerRefundId: string | null;
  amountPaise: number;
};

/** What the browser needs to open the provider's payment window. Never a secret. */
export type PaymentWindow = { provider: string; providerOrderId: string };

/** The company that takes payments. Razorpay arrives with its account; until then there is the test version below. */
export type PaymentProvider = {
  name: string;
  /** Asks the provider to expect an amount. `reference` is our order number. */
  createOrder(input: { reference: string; amountPaise: number }): Promise<{ id: string }>;
  /** Used when a message may have been missed. Null when nothing has been paid. */
  findPayment(providerOrderId: string): Promise<{ id: string; amountPaise: number } | null>;
  /** Safe to repeat: the same `reference` never sends money twice. */
  refund(input: { paymentId: string; amountPaise: number; reference: string }): Promise<{ id: string }>;
  /** Returns null when the signature is wrong. */
  readMessage(headers: IncomingHttpHeaders, body: Buffer): PaymentMessage | null;
  /** Only the test version has this. It pays, and returns the message the provider would send. */
  simulate?(providerOrderId: string): Promise<{ headers: IncomingHttpHeaders; body: Buffer }>;
};

export type TextStore = { read(name: string): Promise<string | null>; write(name: string, value: string): Promise<void> };

export const createFileStore = (folder: string): TextStore => ({
  read: (name) => readFile(join(folder, `${name}.json`), "utf8").catch(() => null),
  async write(name, value) {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, `${name}.json`), value);
  },
});

type LocalOrder = { amountPaise: number; paymentId: string | null; refunds: Record<string, string> };

/** Test version: no money moves. It signs its messages like a real provider, so the same checks run. */
export function createLocalPayments(keys: Keys, store: TextStore): PaymentProvider {
  const sign = (body: Buffer) => keys.sign("local-payment-message", body.toString("base64"));
  async function load(id: string): Promise<LocalOrder> {
    const saved = /^local_[\w-]+$/.test(id) ? await store.read(id) : null;
    if (!saved) throw new Error("The test payment service does not know this order");
    return JSON.parse(saved) as LocalOrder;
  }
  return {
    name: "local",
    async createOrder({ amountPaise }) {
      const id = `local_${randomToken().slice(0, 20)}`;
      await store.write(id, JSON.stringify({ amountPaise, paymentId: null, refunds: {} } satisfies LocalOrder));
      return { id };
    },
    async findPayment(id) {
      const { paymentId, amountPaise } = await load(id);
      return paymentId ? { id: paymentId, amountPaise } : null;
    },
    async refund({ paymentId, reference }) {
      const id = paymentId.replace(/^pay_/, "");
      const order = await load(id);
      order.refunds[reference] ??= `rfnd_${randomToken().slice(0, 20)}`;
      await store.write(id, JSON.stringify(order));
      return { id: order.refunds[reference] };
    },
    readMessage(headers, body) {
      if (!safeEqual(String(headers["x-local-signature"] ?? ""), sign(body))) return null;
      return JSON.parse(body.toString("utf8")) as PaymentMessage;
    },
    async simulate(id) {
      const order = await load(id);
      order.paymentId = `pay_${id}`;
      await store.write(id, JSON.stringify(order));
      const message: PaymentMessage = { eventId: `evt_${id}`, type: "PAID", providerOrderId: id, providerPaymentId: order.paymentId, providerRefundId: null, amountPaise: order.amountPaise };
      const body = Buffer.from(JSON.stringify(message));
      return { headers: { "x-local-signature": sign(body) }, body };
    },
  };
}
