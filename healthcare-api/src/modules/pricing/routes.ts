import { dateTime, idParams, listOf, pageOf, pageQuery, paise, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { Audience, DiscountKind, PriceListKind, type Coupon, type Discount, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, staffActor, uniqueField } from "../access/actor.js";
import { assignedScope } from "../access/staff-principal.js";
import { diff, writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { lockVariant, lowestMrp } from "./prices.js";

const named = z.object({ id: publicId, name: z.string() });
const priceListView = z
  .object({ id: publicId, name: z.string(), kind: z.enum(PriceListKind), isDefault: z.boolean(), priceCount: z.number(), businessCount: z.number() })
  .openapi("PriceList");

const breaks = z
  .array(z.object({ minQuantity: z.number().int().min(1).max(100_000), pricePaise: paise }))
  .max(10, "Use 10 price breaks or fewer.")
  .superRefine((rows, context) => {
    const issue = (index: number, field: string, message: string) => context.addIssue({ code: "custom", path: [index, field], message });
    rows.forEach((row, index) => {
      const before = rows[index - 1];
      if (index === 0 && row.minQuantity !== 1) issue(0, "minQuantity", "The first price must be for 1 unit.");
      if (before && row.minQuantity <= before.minQuantity) issue(index, "minQuantity", "Each quantity must be higher than the one before.");
      if (before && row.pricePaise >= before.pricePaise) issue(index, "pricePaise", "A larger quantity must have a lower price.");
    });
  });
const priceRow = z
  .object({ variantId: publicId, productId: publicId, product: z.string(), variant: z.string(), sku: z.string(), mrpPaise: z.number(), breaks: z.array(z.object({ minQuantity: z.number(), pricePaise: z.number() })) })
  .openapi("VariantPrices");

const discountFields = {
  kind: z.enum(DiscountKind),
  /** Basis points for PERCENT, paise for AMOUNT. */
  value: paise,
  audience: z.enum(Audience),
  startsAt: dateTime,
  endsAt: dateTime.nullable(),
};
const checkOffer = (value: { kind: DiscountKind; value: number; startsAt: string; endsAt: string | null }, context: z.RefinementCtx) => {
  if (value.kind === "PERCENT" && value.value > 9000) context.addIssue({ code: "custom", path: ["value"], message: "A discount can be 90% at most." });
  if (value.endsAt && value.endsAt <= value.startsAt) context.addIssue({ code: "custom", path: ["endsAt"], message: "The end must be after the start." });
};
const TARGETS = ["BRAND", "CATEGORY", "PRODUCT"] as const;
const discountInput = z
  .object({ name: text(120), ...discountFields, target: z.object({ type: z.enum(TARGETS), id: publicId }).nullable() })
  .superRefine(checkOffer);
const discountView = z
  .object({ id: publicId, name: z.string(), ...discountFields, value: z.number(), target: z.object({ type: z.enum(TARGETS), id: publicId, name: z.string() }).nullable() })
  .openapi("Discount");

const count = z.number().int().min(1).max(1_000_000).nullable();
const couponLimits = { minOrderPaise: z.number().int().min(0).max(1_000_000_000), maxDiscountPaise: paise.nullable(), usageLimit: count, perCustomerLimit: count };
const couponCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,40}$/, "Use 3 to 40 letters, numbers or hyphens.");
const couponInput = z.object({ code: couponCode, ...discountFields, ...couponLimits }).superRefine(checkOffer);
const couponView = z.object({ id: publicId, code: z.string(), ...discountFields, value: z.number(), ...couponLimits, usedCount: z.number() }).openapi("Coupon");

const showCoupon = ({ publicId: id, ...row }: Coupon) => ({ ...row, id, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null });
const dates = <T extends { startsAt: string; endsAt: string | null }>(body: T) => ({ ...body, startsAt: new Date(body.startsAt), endsAt: body.endsAt ? new Date(body.endsAt) : null });
const forAudit = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]));

const listInclude = { _count: { select: { items: true, organisations: true } } } satisfies Prisma.PriceListInclude;
const showList = (row: Prisma.PriceListGetPayload<{ include: typeof listInclude }>) => ({
  id: row.publicId, name: row.name, kind: row.kind, isDefault: row.defaultFor !== null, priceCount: row._count.items, businessCount: row._count.organisations,
});

export function pricingRoutes({ db }: Services): RouteDefinition[] {
  const read = { kind: "staff", permission: "pricing:read" } as const;
  const create = { kind: "staff", permission: "pricing:create" } as const;
  const update = { kind: "staff", permission: "pricing:update" } as const;
  const findList = async (tx: Transaction, id: string) => found(await tx.priceList.findUnique({ where: { publicId: id }, include: listInclude }), "price list");

  const showDiscounts = async (tx: Transaction, rows: Discount[]) => {
    const ids = (field: "brandId" | "categoryId" | "productId") => ({ where: { id: { in: rows.map((row) => row[field]).filter((id) => id !== null) } }, select: { id: true, publicId: true, name: true } });
    const [brands, categories, products] = await Promise.all([tx.brand.findMany(ids("brandId")), tx.category.findMany(ids("categoryId")), tx.product.findMany(ids("productId"))]);
    return rows.map((row) => {
      const pick = (type: (typeof TARGETS)[number], list: typeof brands, id: bigint | null) => {
        const item = id === null ? undefined : list.find((entry) => entry.id === id);
        return item && { type, id: item.publicId, name: item.name };
      };
      const target = pick("BRAND", brands, row.brandId) ?? pick("CATEGORY", categories, row.categoryId) ?? pick("PRODUCT", products, row.productId) ?? null;
      return { ...row, id: row.publicId, target, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null };
    });
  };
  const discountData = async (tx: Transaction, { target, ...body }: z.output<typeof discountInput>) => {
    const where = { where: { publicId: target?.id ?? "" }, select: { id: true } };
    const of = async (type: (typeof TARGETS)[number], work: () => Promise<{ id: bigint } | null>) => {
      if (target?.type !== type) return null;
      const row = await work();
      if (!row) throw fieldError("target", "Choose what this discount applies to.");
      return row.id;
    };
    return {
      ...dates(body),
      brandId: await of("BRAND", () => tx.brand.findUnique(where)),
      categoryId: await of("CATEGORY", () => tx.category.findUnique(where)),
      productId: await of("PRODUCT", () => tx.product.findUnique(where)),
    };
  };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/price-lists",
      summary: "List price lists",
      access: read,
      responses: { 200: { description: "Every price list", schema: z.object({ data: z.array(priceListView) }) } },
      handler: async () => ({ data: (await db.priceList.findMany({ include: listInclude, orderBy: { id: "asc" } })).map(showList) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/price-lists",
      summary: "Add a wholesale price list for chosen businesses",
      access: create,
      body: z.object({ name: text(120) }),
      responses: { 201: { description: "Added", schema: priceListView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("name", "Another price list has this name.", db.$transaction(async (tx) => {
          const row = await tx.priceList.create({ data: { ...body, kind: "WHOLESALE" }, include: listInclude });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "price_list.created", entity: { type: "price_list", id: row.publicId } });
          return showList(row);
        })),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/price-lists/{id}",
      summary: "Rename a price list",
      access: update,
      params: idParams,
      body: z.object({ name: text(120) }),
      responses: { 200: { description: "Saved", schema: priceListView } },
      handler: ({ staff, params, body, meta }) =>
        uniqueField("name", "Another price list has this name.", db.$transaction(async (tx) => {
          const before = await findList(tx, params.id);
          await tx.priceList.update({ where: { id: before.id }, data: body });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "price_list.renamed", entity: { type: "price_list", id: params.id }, changes: { from: before.name, to: body.name } });
          return showList({ ...before, ...body });
        })),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/price-lists/{id}/prices",
      summary: "Every variant with its prices in one list",
      access: read,
      params: idParams,
      query: z.object({ ...pageQuery, onlyWithout: z.enum(["true"]).optional() }),
      responses: { 200: { description: "Variants", schema: listOf(priceRow) } },
      async handler({ params, query }) {
        const { q, page, pageSize, onlyWithout } = query;
        const list = await findList(db, params.id);
        const where: Prisma.ProductVariantWhereInput = {
          archivedAt: null,
          product: { status: { not: "ARCHIVED" } },
          ...(onlyWithout && { prices: { none: { priceListId: list.id } } }),
          ...(q && { OR: [{ sku: { startsWith: q } }, { product: { name: { contains: q } } }] }),
        };
        const [rows, total] = await Promise.all([
          db.productVariant.findMany({
            where,
            include: { product: { select: { publicId: true, name: true } }, prices: { where: { priceListId: list.id }, orderBy: { minQuantity: "asc" } } },
            orderBy: [{ product: { name: "asc" } }, { position: "asc" }, { id: "asc" }],
            ...pageOf(query),
          }),
          db.productVariant.count({ where }),
        ]);
        return {
          data: rows.map((row) => ({ variantId: row.publicId, productId: row.product.publicId, product: row.product.name, variant: row.name, sku: row.sku, mrpPaise: row.mrpPaise, breaks: row.prices })),
          meta: { page, pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/price-lists/{id}/prices/{variantId}",
      summary: "Replace a variant's prices in one list. No rows removes them.",
      access: update,
      params: z.object({ id: publicId, variantId: publicId }),
      body: z.object({ breaks }),
      responses: { 200: { description: "Saved", schema: z.object({ breaks: priceRow.shape.breaks }) } },
      handler: ({ staff, params, body, meta }) =>
        busyTransaction(db, async (tx) => {
          const list = await findList(tx, params.id);
          const { id: variantId } = found(await tx.productVariant.findUnique({ where: { publicId: params.variantId }, select: { id: true } }), "variant");
          await lockVariant(tx, variantId);
          const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId }, include: { product: { select: { status: true } }, prices: { where: { priceListId: list.id }, orderBy: { minQuantity: "asc" } } } });
          if (list.kind === "RETAIL") {
            const limit = await lowestMrp(tx, variantId, variant.mrpPaise);
            const index = body.breaks.findIndex(({ pricePaise }) => pricePaise > limit);
            if (index >= 0) throw fieldError(`breaks.${index}.pricePaise`, `The price cannot be above the MRP of ₹${limit / 100}.`);
            if (!body.breaks.length && variant.product.status === "PUBLISHED") throw new AppError("CONFLICT", "This product is on sale, so it needs a retail price.");
          }
          await tx.priceListItem.deleteMany({ where: { priceListId: list.id, variantId } });
          await tx.priceListItem.createMany({ data: body.breaks.map((row) => ({ ...row, priceListId: list.id, variantId })) });
          const plain = (rows: { minQuantity: number; pricePaise: number }[]) => rows.map(({ minQuantity, pricePaise }) => ({ minQuantity, pricePaise }));
          await writeAudit(tx, meta, {
            actor: staffActor(staff),
            action: "price.changed",
            entity: { type: "variant", id: params.variantId },
            changes: { list: list.publicId, prices: { from: plain(variant.prices), to: body.breaks } },
          });
          return { breaks: body.breaks };
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/price-lists/{id}/businesses",
      summary: "Businesses that use this list",
      access: read,
      params: idParams,
      responses: { 200: { description: "Businesses", schema: z.object({ data: z.array(named) }) } },
      async handler({ staff, params }) {
        const list = await findList(db, params.id);
        const rows = await db.organisation.findMany({ where: { priceListId: list.id, AND: [assignedScope(staff)] }, orderBy: { legalName: "asc" }, take: 500 });
        return { data: rows.map((row) => ({ id: row.publicId, name: row.legalName })) };
      },
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/organisations/{id}/price-list",
      summary: "Give a business its own price list, or the default one",
      access: update,
      params: idParams,
      body: z.object({ priceListId: publicId.nullable() }),
      responses: { 200: { description: "Saved", schema: z.object({ priceList: named.nullable() }) } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const business = found(await tx.organisation.findFirst({ where: { publicId: params.id, AND: [assignedScope(staff)] }, include: { priceList: true } }), "business");
          const list = body.priceListId ? await tx.priceList.findFirst({ where: { publicId: body.priceListId, kind: "WHOLESALE" } }) : null;
          if (body.priceListId && !list) throw fieldError("priceListId", "Choose a wholesale price list.");
          await tx.organisation.update({ where: { id: business.id }, data: { priceListId: list?.defaultFor ? null : (list?.id ?? null) } });
          await writeAudit(tx, meta, {
            actor: staffActor(staff),
            action: "organisation.price_list_changed",
            entity: { type: "organisation", id: params.id },
            changes: { priceList: { from: business.priceList?.publicId ?? null, to: list?.publicId ?? null } },
          });
          return { priceList: list && { id: list.publicId, name: list.name } };
        }),
    }),

    defineRoute({
      method: "get",
      path: "/v1/admin/discounts",
      summary: "List discounts",
      access: read,
      query: z.object(pageQuery),
      responses: { 200: { description: "Discounts, latest start first", schema: listOf(discountView) } },
      async handler({ query }) {
        const where: Prisma.DiscountWhereInput = query.q ? { name: { contains: query.q } } : {};
        const [rows, total] = await Promise.all([db.discount.findMany({ where, orderBy: [{ startsAt: "desc" }, { id: "desc" }], ...pageOf(query) }), db.discount.count({ where })]);
        return { data: await showDiscounts(db, rows), meta: { page: query.page, pageSize: query.pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/discounts",
      summary: "Add a discount",
      access: create,
      body: discountInput,
      responses: { 201: { description: "Added", schema: discountView } },
      handler: ({ staff, body, meta }) =>
        db.$transaction(async (tx) => {
          const row = await tx.discount.create({ data: await discountData(tx, body) });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "discount.created", entity: { type: "discount", id: row.publicId }, changes: { ...body } });
          return (await showDiscounts(tx, [row]))[0];
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/discounts/{id}",
      summary: "Change a discount",
      access: update,
      params: idParams,
      body: discountInput,
      responses: { 200: { description: "Saved", schema: discountView } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const before = found(await tx.discount.findUnique({ where: { publicId: params.id } }), "discount");
          const row = await tx.discount.update({ where: { id: before.id }, data: await discountData(tx, body) });
          const { name, kind, value, audience, startsAt, endsAt } = before;
          const after = { name: body.name, kind: body.kind, value: body.value, audience: body.audience, startsAt: body.startsAt, endsAt: body.endsAt };
          const changes = diff(forAudit({ name, kind, value, audience, startsAt, endsAt }), after) ?? {};
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "discount.changed", entity: { type: "discount", id: params.id }, changes: { ...changes, target: body.target } });
          return (await showDiscounts(tx, [row]))[0];
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/admin/discounts/{id}",
      summary: "Delete a discount. Prices return to normal at once.",
      access: { kind: "staff", permission: "pricing:delete" },
      params: idParams,
      responses: { 204: { description: "Deleted" } },
      handler: ({ staff, params, meta }) =>
        db.$transaction(async (tx) => {
          const row = found(await tx.discount.findUnique({ where: { publicId: params.id } }), "discount");
          await tx.discount.delete({ where: { id: row.id } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "discount.deleted", entity: { type: "discount", id: params.id }, changes: { name: row.name } });
        }),
    }),

    defineRoute({
      method: "get",
      path: "/v1/admin/coupons",
      summary: "List coupons",
      access: read,
      query: z.object(pageQuery),
      responses: { 200: { description: "Coupons, latest start first", schema: listOf(couponView) } },
      async handler({ query }) {
        const where: Prisma.CouponWhereInput = query.q ? { code: { contains: query.q } } : {};
        const [rows, total] = await Promise.all([db.coupon.findMany({ where, orderBy: [{ startsAt: "desc" }, { id: "desc" }], ...pageOf(query) }), db.coupon.count({ where })]);
        return { data: rows.map(showCoupon), meta: { page: query.page, pageSize: query.pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/coupons",
      summary: "Add a coupon",
      access: create,
      body: couponInput,
      responses: { 201: { description: "Added", schema: couponView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("code", "Another coupon has this code.", db.$transaction(async (tx) => {
          const row = await tx.coupon.create({ data: dates(body) });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "coupon.created", entity: { type: "coupon", id: row.publicId }, changes: { coupon: row.code, kind: row.kind, value: row.value } });
          return showCoupon(row);
        })),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/coupons/{id}",
      summary: "Change a coupon. End it by setting an end time.",
      access: update,
      params: idParams,
      body: couponInput,
      responses: { 200: { description: "Saved", schema: couponView } },
      handler: ({ staff, params, body, meta }) =>
        uniqueField("code", "Another coupon has this code.", busyTransaction(db, async (tx) => {
          await tx.$queryRaw`SELECT id FROM coupons WHERE public_id = ${params.id} FOR UPDATE`;
          const before = found(await tx.coupon.findUnique({ where: { publicId: params.id } }), "coupon");
          if (body.usageLimit !== null && body.usageLimit < before.usedCount) throw fieldError("usageLimit", `This coupon has already been used ${before.usedCount} times.`);
          if (before.usedCount && body.code !== before.code) throw fieldError("code", "The code cannot change after someone has used it.");
          const row = await tx.coupon.update({ where: { id: before.id }, data: dates(body) });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "coupon.changed", entity: { type: "coupon", id: params.id }, changes: diff(forAudit(before), body) ?? {} });
          return showCoupon(row);
        })),
    }),
  ];
}
