import { randomUUID } from "node:crypto";
import type { createHarness } from "./harness.js";

type Harness = ReturnType<typeof createHarness>;
type Client = ReturnType<Harness["client"]>;

/** Every test file uses the same company, because the files share one database. It sends from Maharashtra (27). */
const COMPANY = {
  dispatchState: "27", legalName: "Healtheasy Test Private Limited", gstin: "27AAPFU0939F1ZV", address: "1 Test Road, Pune 411001", email: "", phone: "", fssaiLicence: "",
  bankAccountName: "Healtheasy Test", bankAccountNumber: "000111222333", bankIfsc: "HDFC0001234", bankName: "Test Bank", grievanceOfficer: "Test Officer",
};
export const setCompany = ({ db }: Harness) => db.setting.update({ where: { key: "business" }, data: { value: COMPANY } });

export const PUNE = { name: "Asha Rao", phone: "9876543210", line1: "12 MG Road", line2: null, city: "Pune", stateCode: "27", pincode: "411001" };
export const BENGALURU = { ...PUNE, city: "Bengaluru", stateCode: "29", pincode: "560001" };

type Item = { variant: { publicId: string } };
type Options = { paymentMethod?: "ONLINE" | "COD" | "BANK_TRANSFER"; shipping?: typeof PUNE; idempotencyKey?: string; [other: string]: unknown };

export const addToCart = (client: Client, { variant }: Item, quantity = 1) => client.post("/v1/store/cart/items", { variantId: variant.publicId, quantity });

/** The checkout form as the store sends it, with the total the buyer sees now. */
export async function checkoutForm(client: Client, { shipping = PUNE, paymentMethod = "ONLINE", ...rest }: Options = {}) {
  const { body } = await client.post("/v1/store/checkout/preview", { shipping });
  return {
    idempotencyKey: randomUUID(), email: `guest-${randomUUID()}@shop.test`, phone: "9876543210", shipping, billing: null, paymentMethod, note: "",
    expectedTotalPaise: body.cart.totals.totalPaise as number, saveAddress: false, acceptTerms: true, ...rest,
  };
}

/** Puts a product in the cart and places the order. Returns the answer of the API. */
export async function placeOrder(client: Client, items: [Item, number][], options: Options = {}) {
  for (const [item, quantity] of items) await addToCart(client, item, quantity);
  return client.post("/v1/store/orders", await checkoutForm(client, options));
}

/** Pays with the test provider, which sends its signed message. */
export const pay = (client: Client, order: { window: { providerOrderId: string } }) => client.post(`/v1/store/test-payments/${order.window.providerOrderId}`);

/** An order that was placed and paid online, from a new guest unless a client is given. */
export async function paidOrder(shop: Harness, items: [Item, number][], { client = shop.client("customer"), ...options }: Options & { client?: Client } = {}) {
  const { body } = await placeOrder(client, items, options);
  await pay(client, body);
  return { ...body, client } as { id: string; number: string; key: string | null; totalPaise: number; client: Client };
}

export const send = (staff: Client, id: string) => staff.post(`/v1/admin/orders/${id}/dispatch`, { courier: true });
export const deliver = (staff: Client, id: string) => staff.post(`/v1/admin/orders/${id}/delivered`);

/** An order that was paid, sent and delivered. */
export async function deliveredOrder(shop: Harness, staff: Client, items: [Item, number][], options: Parameters<typeof paidOrder>[2] = {}) {
  const order = await paidOrder(shop, items, options);
  await send(staff, order.id);
  await deliver(staff, order.id);
  return order;
}

/** For orders written straight to the database. Every order has an address, and the order lists of other tests read it. */
export const SHIP_TO = { create: { kind: "SHIPPING" as const, name: "Asha Rao", line1: "12 MG Road", city: "Pune", stateCode: "27", pincode: "411001", phone: "+919876543210" } };
