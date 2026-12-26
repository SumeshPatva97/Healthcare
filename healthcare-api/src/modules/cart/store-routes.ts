import { publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { found } from "../access/actor.js";
import { cartView, changeCart, loadCart, MAX_CART_LINES, mergeCarts } from "./cart.js";
import { buyerOf, couponKey, priceLines } from "./pricing.js";

const quantity = z.number().int().min(1, "Choose at least 1.").max(100_000);
const variantParams = z.object({ variantId: publicId });
const responses = { 200: { description: "The cart, with prices worked out now", schema: cartView } };
const rateLimit = { limit: 300, windowSeconds: 600 };

export function cartRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  const access = { kind: "shopper" } as const;
  return [
    defineRoute({
      method: "get",
      path: "/v1/store/cart",
      summary: "The visitor's or customer's cart",
      access,
      responses,
      async handler({ customer, guest }) {
        await mergeCarts(services, { customer, guest });
        return loadCart(db, { customer, guest });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/cart/items",
      summary: "Add units of a product to the cart",
      access,
      rateLimit,
      body: z.object({ variantId: publicId, quantity }),
      responses,
      handler: ({ customer, guest, res, body }) =>
        changeCart(services, { customer, guest }, res, async (tx, cart) => {
          const variant = found(await tx.productVariant.findFirst({ where: { publicId: body.variantId, archivedAt: null, product: { status: "PUBLISHED" } } }), "product");
          const existing = cart.items.find(({ variantId }) => variantId === variant.id);
          if (!existing && cart.items.length >= MAX_CART_LINES) throw new AppError("CONFLICT", `A cart holds up to ${MAX_CART_LINES} products. Remove one first.`);
          const total = Math.min((existing?.quantity ?? 0) + body.quantity, 100_000);
          await tx.cartItem.upsert({
            where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } },
            create: { cartId: cart.id, variantId: variant.id, quantity: total },
            update: { quantity: total },
          });
        }),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/store/cart/items/{variantId}",
      summary: "Change how many units of a product are in the cart",
      access,
      rateLimit,
      params: variantParams,
      body: z.object({ quantity }),
      responses,
      handler: ({ customer, guest, res, params, body }) =>
        changeCart(services, { customer, guest }, res, async (tx, cart) => {
          const changed = await tx.cartItem.updateMany({ where: { cartId: cart.id, variant: { publicId: params.variantId } }, data: { quantity: body.quantity } });
          if (!changed.count) throw new AppError("NOT_FOUND", "This product is no longer in your cart.");
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/cart/items/{variantId}",
      summary: "Take a product out of the cart",
      access,
      rateLimit,
      params: variantParams,
      responses,
      handler: ({ customer, guest, res, params }) =>
        changeCart(services, { customer, guest }, res, async (tx, cart) => {
          await tx.cartItem.deleteMany({ where: { cartId: cart.id, variant: { publicId: params.variantId } } });
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/store/cart/coupon",
      summary: "Use a coupon code, or null to remove it",
      access,
      rateLimit: { limit: 30, windowSeconds: 600 },
      body: z.object({ code: z.string().trim().toUpperCase().min(1, "Enter a coupon code.").max(40).nullable() }),
      responses,
      handler: ({ customer, guest, res, body }) =>
        changeCart(services, { customer, guest }, res, async (tx, cart) => {
          if (body.code) {
            const { coupon } = await priceLines(tx, { buyer: buyerOf(customer), lines: cart.items, couponCode: body.code, customerKey: couponKey(customer, null) });
            if (coupon?.problem) throw new AppError("VALIDATION_FAILED", coupon.problem, [{ path: "code", message: coupon.problem }]);
          }
          await tx.cart.update({ where: { id: cart.id }, data: { couponCode: body.code } });
        }),
    }),
  ];
}
