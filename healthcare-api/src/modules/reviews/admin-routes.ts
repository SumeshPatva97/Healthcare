import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { type Prisma, ReviewStatus } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { type RequestMeta, writeAudit } from "../audit/audit.js";
import { nextVersion } from "./version.js";

const reviewView = z
  .object({
    id: publicId,
    product: z.object({ id: publicId, name: z.string() }),
    authorName: z.string(),
    rating: z.number(),
    title: z.string().nullable(),
    text: z.string(),
    status: z.enum(ReviewStatus),
    /** Why it was rejected. */
    note: z.string().nullable(),
    moderator: z.string().nullable(),
    moderatedAt: dateTime.nullable(),
    createdAt: dateTime,
    /** Send this back with a decision, to show which text it is about. */
    updatedAt: dateTime,
  })
  .openapi("ReviewForStaff");

const include = { product: { select: { publicId: true, name: true } }, moderator: { select: { name: true } } } satisfies Prisma.ProductReviewInclude;
const toView = (row: Prisma.ProductReviewGetPayload<{ include: typeof include }>) => ({
  ...row,
  id: row.publicId,
  product: { id: row.product.publicId, name: row.product.name },
  text: row.body,
  moderator: row.moderator?.name ?? null,
  moderatedAt: row.moderatedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export function reviewAdminRoutes({ db }: Services): RouteDefinition[] {
  const seen = z.object({ updatedAt: dateTime });
  const access = { kind: "staff", permission: "reviews:approve" } as const;
  const responses = { 200: { description: "Saved", schema: reviewView } };

  type Decision = { staff: StaffPrincipal; meta: RequestMeta; id: string; status: "APPROVED" | "REJECTED"; seenAt: string; note: string | null };
  /** The customer can change the text at any time, so a decision counts only for the version the moderator has read. */
  const decide = ({ staff, meta, id, status, seenAt, note }: Decision) =>
    busyTransaction(db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM product_reviews WHERE public_id = ${id} FOR UPDATE`;
      const before = found(await tx.productReview.findUnique({ where: { publicId: id }, include }), "review");
      if (before.updatedAt.getTime() !== Date.parse(seenAt) || before.status === status) throw new AppError("CONFLICT", STALE);
      const row = await tx.productReview.update({
        where: { id: before.id },
        data: { status, note, moderatorId: staff.id, moderatedAt: new Date(), updatedAt: nextVersion(before.updatedAt) },
        include,
      });
      await writeAudit(tx, meta, {
        actor: staffActor(staff),
        action: `review.${status.toLowerCase()}`,
        entity: { type: "review", id },
        changes: { status: { from: before.status, to: status }, product: before.product.publicId, ...(note && { note }) },
      });
      return toView(row);
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/reviews",
      summary: "Product reviews, those waiting for a decision first",
      access: { kind: "staff", permission: "reviews:read" },
      query: z.object({ ...pageQuery, status: z.enum(ReviewStatus).optional() }),
      responses: { 200: { description: "Reviews", schema: listOf(reviewView) } },
      async handler({ query }) {
        const { q, status, page, pageSize } = query;
        const where: Prisma.ProductReviewWhereInput = {
          ...(status && { status }),
          ...(q && { OR: [{ product: { name: { contains: q } } }, { authorName: { contains: q } }, { title: { contains: q } }, { body: { contains: q } }] }),
        };
        // Whoever has waited longest comes first. Decided reviews are listed from the newest.
        const order = status && status !== "PENDING" ? "desc" : "asc";
        const [rows, total] = await Promise.all([
          db.productReview.findMany({ where, include, orderBy: [{ status: "asc" }, { createdAt: order }, { id: order }], ...pageOf(query) }),
          db.productReview.count({ where }),
        ]);
        return { data: rows.map(toView), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/reviews/{id}/approve",
      summary: "Show a review in the store",
      access,
      params: idParams,
      body: seen,
      responses,
      handler: ({ staff, meta, params, body }) => decide({ staff, meta, id: params.id, status: "APPROVED", seenAt: body.updatedAt, note: null }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/reviews/{id}/reject",
      summary: "Keep a review out of the store, or take it down",
      access,
      params: idParams,
      body: seen.extend({ note: text(500) }),
      responses,
      handler: ({ staff, meta, params, body }) => decide({ staff, meta, id: params.id, status: "REJECTED", seenAt: body.updatedAt, note: body.note }),
    }),
  ];
}
