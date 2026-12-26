import type { Response } from "express";
import { orNull, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Shopper } from "../../http/routes.js";
import { sha256 } from "../../lib/crypto.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { imageView, showImage } from "../media/routes.js";
import { clearCartCookie, setCartCookie } from "./cookie.js";
import { buyerOf, couponKey, priceLines, type Priced, type PricedLine } from "./pricing.js";

export const MAX_CART_LINES = 50;

export const lineView = z
  .object({
    variantId: publicId,
    product: z.object({ name: z.string(), slug: z.string() }),
    name: z.string(),
    sku: z.string(),
    image: orNull(imageView),
    quantity: z.number(),
    minQuantity: z.number(),
    multiple: z.number(),
    unitPricePaise: z.number(),
    beforeDiscountPaise: z.number(),
    mrpPaise: z.number(),
    linePaise: z.number(),
    problem: z.string().nullable(),
  })
  .openapi("CartLine");
export const totalsView = z
  .object({
    /** Whether prices and delivery include GST (retail) or it is added on top (business). */
    taxIncluded: z.boolean(),
    subtotalPaise: z.number(),
    couponPaise: z.number(),
    shippingPaise: z.number(),
    taxPaise: z.number(),
    totalPaise: z.number(),
  })
  .openapi("CartTotals");
export const cartView = z
  .object({
    lines: z.array(lineView),
    /** Units in the cart. */
    count: z.number(),
    coupon: z.object({ code: z.string(), savingPaise: z.number(), problem: z.string().nullable() }).nullable(),
    totals: totalsView,
    /** Retail orders from this value are delivered free. */
    freeShippingFromPaise: z.number().nullable(),
    needsQuote: z.boolean(),
    /** Every line can be ordered as it is. */
    ready: z.boolean(),
  })
  .openapi("Cart");

export const showLine = ({ variant, quantity, unitPricePaise, beforeDiscountPaise, minQuantity, multiple, problem }: PricedLine): z.output<typeof lineView> => ({
  variantId: variant.publicId,
  product: { name: variant.product.name, slug: variant.product.slug },
  name: variant.name,
  sku: variant.sku,
  image: variant.product.media[0] ? showImage(variant.product.media[0].asset) : null,
  quantity,
  minQuantity,
  multiple,
  unitPricePaise,
  beforeDiscountPaise,
  mrpPaise: variant.mrpPaise,
  linePaise: unitPricePaise * quantity,
  problem,
});

export const showCart = (priced: Priced): z.output<typeof cartView> => ({
  lines: priced.lines.map(showLine),
  count: priced.lines.reduce((sum, { quantity }) => sum + quantity, 0),
  coupon: priced.coupon,
  totals: priced,
  freeShippingFromPaise: priced.taxIncluded ? priced.rules.freeShippingFromPaise : null,
  needsQuote: priced.needsQuote,
  ready: priced.lines.length > 0 && priced.lines.every(({ problem }) => problem === null) && !priced.coupon?.problem,
});

const include = { items: { orderBy: { id: "asc" } } } as const;
const ownerOf = ({ customer, guest }: Shopper) => (customer ? { customerId: customer.id } : guest ? { tokenHash: sha256(guest) } : null);

export const findCart = async (tx: Transaction, shopper: Shopper) => {
  const owner = ownerOf(shopper);
  return owner && tx.cart.findUnique({ where: owner as { customerId: bigint }, include });
};

/** Makes changes to one cart happen one after another. Call it first. */
export async function lockCart(tx: Transaction, shopper: Shopper) {
  const cart = await findCart(tx, shopper);
  if (!cart) return null;
  await tx.$queryRaw`SELECT id FROM carts WHERE id = ${cart.id} FOR UPDATE`;
  return findCart(tx, shopper);
}

export async function loadCart(tx: Transaction, shopper: Shopper) {
  const cart = await findCart(tx, shopper);
  const { customer } = shopper;
  return showCart(await priceLines(tx, { buyer: buyerOf(customer), lines: cart?.items ?? [], couponCode: cart?.couponCode ?? null, customerKey: couponKey(customer, null) }));
}

/** Moves what a guest chose into the customer's own cart. The larger quantity wins, so logging in never doubles an order. */
async function adoptGuestCart(tx: Transaction, customerId: bigint, guest: string): Promise<void> {
  const [row] = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM carts WHERE token_hash = ${sha256(guest)} FOR UPDATE`;
  if (!row) return;
  const theirs = await tx.cart.findUniqueOrThrow({ where: { id: row.id }, include });
  await tx.cart.createMany({ data: [{ customerId }], skipDuplicates: true });
  const own = await tx.cart.findUniqueOrThrow({ where: { customerId }, include });
  for (const { variantId, quantity } of theirs.items) {
    const existing = own.items.find((item) => item.variantId === variantId);
    if (existing) await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: Math.max(existing.quantity, quantity) } });
    else if (own.items.length + theirs.items.length <= MAX_CART_LINES * 2) await tx.cartItem.create({ data: { cartId: own.id, variantId, quantity } });
  }
  if (!own.couponCode && theirs.couponCode) await tx.cart.update({ where: { id: own.id }, data: { couponCode: theirs.couponCode } });
  await tx.cart.delete({ where: { id: theirs.id } });
}

/** Joins a guest's cart to the customer's after login. Pages cannot change cookies, so the old cookie may stay for a while without effect. */
export async function mergeCarts({ db }: Pick<Services, "db">, { customer, guest }: Shopper): Promise<void> {
  if (!customer || !guest) return;
  if (!(await db.cart.findUnique({ where: { tokenHash: sha256(guest) }, select: { id: true } }))) return;
  await busyTransaction(db, (tx) => adoptGuestCart(tx, customer.id, guest));
}

/** Runs a change on the shopper's cart, creating the cart and its cookie when needed, and returns the new cart. */
export async function changeCart(services: Services, shopper: Shopper, res: Response, work: (tx: Transaction, cart: { id: bigint; items: { id: bigint; variantId: bigint; quantity: number }[] }) => Promise<void>) {
  const { db } = services;
  await mergeCarts(services, shopper);
  let owner = shopper;
  if (shopper.customer && shopper.guest) clearCartCookie(res, services);
  if (!shopper.customer && !shopper.guest) owner = { customer: null, guest: setCartCookie(res, services) };
  const { customer, guest } = owner;
  return busyTransaction(db, async (tx) => {
    await tx.cart.createMany({ data: [customer ? { customerId: customer.id } : { tokenHash: sha256(guest!) }], skipDuplicates: true });
    const cart = (await lockCart(tx, owner))!;
    await work(tx, cart);
    await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    return loadCart(tx, owner);
  });
}
