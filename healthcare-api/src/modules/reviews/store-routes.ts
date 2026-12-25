import { dateTime, listOf, optionalText, orNull, pageOf, pageQuery, publicId, slug, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { type ProductReview, ReviewStatus } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { lockCustomer } from "../customers/helpers.js";
import { loadRatings } from "./ratings.js";
import { hasReceived } from "./verified-buyer.js";
import { nextVersion } from "./version.js";

const NAME_LENGTH = 60;
const STARS = [5, 4, 3, 2, 1] as const;
const RATING_NEEDED = "Choose from 1 to 5 stars.";

const reviewView = z.object({ id: publicId, authorName: z.string(), rating: z.number(), title: z.string().nullable(), text: z.string(), createdAt: dateTime }).openapi("StoreReview");
const reviewList = listOf(reviewView).extend({
  average: z.number().nullable(),
  spread: z.array(z.object({ stars: z.number(), count: z.number() })),
});
const ownView = z.object({ authorName: z.string(), rating: z.number(), title: z.string().nullable(), text: z.string(), status: z.enum(ReviewStatus) }).openapi("OwnReview");
const reviewInput = z.object({
  rating: z.number(RATING_NEEDED).int(RATING_NEEDED).min(1, RATING_NEEDED).max(5, RATING_NEEDED),
  title: optionalText(120).optional(),
  text: text(2000),
  authorName: optionalText(NAME_LENGTH).optional(),
});

const firstName = (name: string) => (name.trim().split(/\s+/)[0] || "Customer").slice(0, NAME_LENGTH);
const showOwn = (row: ProductReview) => ({ ...row, text: row.body });

export function reviewStoreRoutes({ db }: Services): RouteDefinition[] {
  const params = z.object({ slug });
  const productAt = async (tx: Transaction, address: string) =>
    found(await tx.product.findFirst({ where: { slug: address, status: "PUBLISHED" }, select: { id: true } }), "product");

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/products/{slug}/reviews",
      summary: "Approved reviews of a product, newest first",
      access: { kind: "public" },
      params,
      query: z.object({ page: pageQuery.page, pageSize: z.coerce.number().int().min(1).max(50).default(10) }),
      responses: { 200: { description: "Reviews, the average and how many people gave each number of stars", schema: reviewList } },
      async handler({ params, query }) {
        const { id: productId } = await productAt(db, params.slug);
        const where = { productId, status: "APPROVED" } as const;
        const [ratings, counts, rows] = await Promise.all([
          loadRatings(db, [productId]),
          db.productReview.groupBy({ by: ["rating"], where, _count: true }),
          db.productReview.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
        ]);
        const rating = ratings.get(productId);
        return {
          data: rows.map((row) => ({ ...row, id: row.publicId, text: row.body, createdAt: row.createdAt.toISOString() })),
          meta: { page: query.page, pageSize: query.pageSize, total: rating?.count ?? 0 },
          average: rating?.average ?? null,
          spread: STARS.map((stars) => ({ stars, count: counts.find((row) => row.rating === stars)?._count ?? 0 })),
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/products/{slug}/my-review",
      summary: "Whether the customer may review a product, and what they wrote before",
      access: { kind: "customer" },
      params,
      responses: { 200: { description: "The customer's own review, if any", schema: z.object({ canWrite: z.boolean(), suggestedName: z.string(), review: orNull(ownView) }) } },
      async handler({ customer, params }) {
        const { id: productId } = await productAt(db, params.slug);
        const [canWrite, row] = await Promise.all([
          hasReceived(db, customer.id, productId),
          db.productReview.findUnique({ where: { productId_customerId: { productId, customerId: customer.id } } }),
        ]);
        return { canWrite, suggestedName: firstName(customer.name), review: row && showOwn(row) };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/products/{slug}/reviews",
      summary: "Write a review, or change an earlier one. It is shown after a person has approved it.",
      access: { kind: "customer" },
      rateLimit: { limit: 20, windowSeconds: 3600 },
      params,
      body: reviewInput,
      responses: { 200: { description: "Saved, and waiting for approval", schema: ownView } },
      handler: ({ customer, params, body }) =>
        busyTransaction(db, async (tx) => {
          await lockCustomer(tx, customer.id);
          const { id: productId } = await productAt(tx, params.slug);
          if (!(await hasReceived(tx, customer.id, productId))) {
            throw new AppError("FORBIDDEN", "You can review a product after you have bought and received it.");
          }
          // A moderator may be deciding about the earlier text at this moment.
          await tx.$queryRaw`SELECT id FROM product_reviews WHERE product_id = ${productId} AND customer_id = ${customer.id} FOR UPDATE`;
          const key = { productId, customerId: customer.id };
          const before = await tx.productReview.findUnique({ where: { productId_customerId: key } });
          const data = {
            rating: body.rating, title: body.title ?? null, body: body.text, authorName: body.authorName ?? firstName(customer.name),
            status: "PENDING", moderatorId: null, moderatedAt: null, note: null, updatedAt: nextVersion(before?.updatedAt),
          } as const;
          return showOwn(await (before ? tx.productReview.update({ where: { id: before.id }, data }) : tx.productReview.create({ data: { ...data, ...key } })));
        }),
    }),
  ];
}
