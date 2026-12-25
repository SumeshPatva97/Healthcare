import { publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { found } from "../access/actor.js";
import { lockCustomer } from "../customers/helpers.js";

const MAX_ITEMS = 100;

/** The same rule as the product list, so every saved product can be shown. */
const onSale = {
  status: "PUBLISHED",
  variants: { some: { archivedAt: null, prices: { some: { priceList: { defaultFor: "RETAIL" } } } } },
} satisfies Prisma.ProductWhereInput;

export function wishlistRoutes({ db }: Services): RouteDefinition[] {
  const access = { kind: "customer" } as const;
  const params = z.object({ productId: publicId });

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/wishlist",
      summary: "IDs of the products the customer has saved and that are still on sale",
      access,
      responses: { 200: { description: "Newest first", schema: z.object({ data: z.array(publicId) }) } },
      async handler({ customer }) {
        const rows = await db.wishlistItem.findMany({
          where: { customerId: customer.id, product: onSale },
          select: { product: { select: { publicId: true } } },
          orderBy: { id: "desc" },
          take: MAX_ITEMS,
        });
        return { data: rows.map(({ product }) => product.publicId) };
      },
    }),
    defineRoute({
      method: "put",
      path: "/v1/store/wishlist/{productId}",
      summary: "Save a product. Saving it again changes nothing.",
      access,
      params,
      responses: { 204: { description: "Saved" } },
      handler: ({ customer, params: { productId } }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const product = found(await tx.product.findFirst({ where: { publicId: productId, ...onSale }, select: { id: true } }), "product");
          const item = { customerId: customer.id, productId: product.id };
          if (await tx.wishlistItem.findUnique({ where: { customerId_productId: item } })) return;
          // Products no longer on sale are not counted, because the customer cannot see them to remove them.
          const count = await tx.wishlistItem.count({ where: { customerId: customer.id, product: onSale } });
          if (count >= MAX_ITEMS) throw new AppError("CONFLICT", `Your wishlist can hold up to ${MAX_ITEMS} products. Remove one first.`);
          await tx.wishlistItem.create({ data: item });
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/wishlist/{productId}",
      summary: "Take a product out of the wishlist",
      access,
      params,
      responses: { 204: { description: "It is not in the wishlist" } },
      async handler({ customer, params: { productId } }) {
        await db.wishlistItem.deleteMany({ where: { customerId: customer.id, product: { publicId: productId } } });
      },
    }),
  ];
}
