import { dateTime, day, dayInput, idParams, listOf, pageOf, pageQuery, paise, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { BatchStatus, MovementType, type Prisma } from "../../generated/prisma/client.js";
import { addDays, indiaDate, toDay } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor, uniqueField } from "../access/actor.js";
import { writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { highestRetailPrice, lockVariant } from "../pricing/prices.js";
import { readSetting } from "../settings/settings.js";
import { loadShelfRules, sellUntil } from "./shelf-life.js";
import { recordMovement, sellableUnits } from "./stock.js";

const quantity = z.number().int().min(1).max(1_000_000);
const variantView = z.object({ id: publicId, productId: publicId, product: z.string(), name: z.string(), sku: z.string() });
const batchView = z
  .object({
    id: publicId,
    batchNumber: z.string(),
    variant: variantView,
    manufacturedOn: day,
    expiresOn: day,
    /** The last day this batch may be sold. */
    sellUntil: day,
    mrpPaise: z.number(),
    status: z.enum(BatchStatus),
    onHand: z.number(),
    reserved: z.number(),
    /** Why units in this batch can or cannot be sold today. */
    sellable: z.enum(["YES", "BLOCKED", "RECALLED", "EXPIRED", "SHELF_LIFE"]),
  })
  .openapi("Batch");
const batchDetail = batchView
  .extend({
    movements: z.array(
      z.object({ id: publicId, type: z.enum(MovementType), quantity: z.number(), reason: z.string().nullable(), reference: z.string().nullable(), by: z.string().nullable(), createdAt: dateTime }),
    ),
    recalls: z.array(z.object({ reason: z.string(), by: z.string(), createdAt: dateTime })),
  })
  .openapi("BatchDetail");
const stockRow = z
  .object({ variant: variantView, onHand: z.number(), reserved: z.number(), sellable: z.number(), lowStockLevel: z.number(), low: z.boolean(), nextExpiry: day.nullable() })
  .openapi("StockRow");

const variant = { select: { publicId: true, name: true, sku: true, product: { select: { publicId: true, name: true } } } } as const;
const include = { variant, levels: true } satisfies Prisma.BatchInclude;
type Row = Prisma.BatchGetPayload<{ include: typeof include }>;
const showVariant = ({ publicId: id, name, sku, product }: Row["variant"]) => ({ id, name, sku, productId: product.publicId, product: product.name });

function show(row: Row) {
  const today = indiaDate();
  const sellable =
    row.status !== "ACTIVE" ? row.status : row.expiresOn < today ? ("EXPIRED" as const) : row.sellUntil < today ? ("SHELF_LIFE" as const) : ("YES" as const);
  return {
    ...row,
    id: row.publicId,
    variant: showVariant(row.variant),
    manufacturedOn: toDay(row.manufacturedOn),
    expiresOn: toDay(row.expiresOn),
    sellUntil: toDay(row.sellUntil),
    onHand: row.levels.reduce((sum, level) => sum + level.onHand, 0),
    reserved: row.levels.reduce((sum, level) => sum + level.reserved, 0),
    sellable,
  };
}

export function stockRoutes({ db }: Services): RouteDefinition[] {
  const read = { kind: "staff", permission: "stock:read" } as const;

  async function detail(tx: Transaction, id: string) {
    const row = found(
      await tx.batch.findUnique({ where: { publicId: id }, include: { ...include, recalls: { include: { staff: { select: { name: true } } }, orderBy: { id: "desc" } } } }),
      "batch",
    );
    const movements = await tx.stockMovement.findMany({
      where: { levelId: { in: row.levels.map((level) => level.id) } },
      include: { staff: { select: { name: true } } },
      orderBy: { id: "desc" },
      take: 200,
    });
    return {
      ...show(row),
      movements: movements.map((item) => ({ ...item, id: item.publicId, by: item.staff?.name ?? null, createdAt: item.createdAt.toISOString() })),
      recalls: row.recalls.map(({ reason, staff, createdAt }) => ({ reason, by: staff.name, createdAt: createdAt.toISOString() })),
    };
  }

  const setBlocked = (path: "block" | "unblock") => {
    const [from, to] = path === "block" ? (["ACTIVE", "BLOCKED"] as const) : (["BLOCKED", "ACTIVE"] as const);
    return defineRoute({
      method: "post",
      path: `/v1/admin/batches/{id}/${path}`,
      summary: path === "block" ? "Stop selling a batch" : "Sell a blocked batch again",
      access: { kind: "staff", permission: path === "block" ? "stock:update" : "stock:approve" },
      params: idParams,
      body: z.object({ reason: text(500) }),
      responses: { 200: { description: "Saved", schema: batchDetail } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const changed = await tx.batch.updateMany({ where: { publicId: params.id, status: from }, data: { status: to } });
          if (!changed.count) {
            found(await tx.batch.findUnique({ where: { publicId: params.id } }), "batch");
            throw new AppError("CONFLICT", STALE);
          }
          await writeAudit(tx, meta, { actor: staffActor(staff), action: `batch.${path}ed`, entity: { type: "batch", id: params.id }, changes: { reason: body.reason } });
          return detail(tx, params.id);
        }),
    });
  };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/stock",
      summary: "Stock by variant",
      access: read,
      query: z.object(pageQuery),
      responses: { 200: { description: "Variants with their totals", schema: listOf(stockRow) } },
      async handler({ query }) {
        const { q, page, pageSize } = query;
        const where: Prisma.ProductVariantWhereInput = { archivedAt: null, ...(q && { OR: [{ sku: { startsWith: q } }, { product: { name: { contains: q } } }] }) };
        const [rows, total] = await Promise.all([
          db.productVariant.findMany({
            where,
            select: { ...variant.select, id: true, lowStockLevel: true, batches: { where: { levels: { some: { onHand: { gt: 0 } } } }, include: { levels: true }, orderBy: { expiresOn: "asc" } } },
            orderBy: [{ product: { name: "asc" } }, { position: "asc" }, { id: "asc" }],
            ...pageOf(query),
          }),
          db.productVariant.count({ where }),
        ]);
        const sellable = await sellableUnits(db, rows.map(({ id }) => id));
        return {
          data: rows.map((row) => {
            const levels = row.batches.flatMap((batch) => batch.levels);
            const units = sellable.get(row.id) ?? 0;
            return {
              variant: showVariant(row),
              onHand: levels.reduce((sum, level) => sum + level.onHand, 0),
              reserved: levels.reduce((sum, level) => sum + level.reserved, 0),
              sellable: units,
              lowStockLevel: row.lowStockLevel,
              low: units <= row.lowStockLevel,
              nextExpiry: row.batches[0] ? toDay(row.batches[0].expiresOn) : null,
            };
          }),
          meta: { page, pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/stock/alerts",
      summary: "Products running low, batches near expiry, and the last stock check",
      access: read,
      responses: {
        200: {
          description: "What needs attention, 100 of each at most",
          schema: z
            .object({
              low: z.array(z.object({ variant: variantView, sellable: z.number(), lowStockLevel: z.number() })),
              nearExpiry: z.array(batchView),
              check: z.object({ finishedAt: dateTime, differences: z.number() }).nullable(),
            })
            .openapi("StockAlerts"),
        },
      },
      async handler() {
        const { nearExpiryDays } = await readSetting(db, "stock");
        const today = indiaDate();
        const [lowRows, near, check] = await Promise.all([
          db.$queryRaw<{ id: bigint; units: unknown }[]>`
            SELECT v.id, v.low_stock_level AS low, COALESCE(SUM(l.on_hand - l.reserved), 0) AS units
            FROM product_variants v JOIN products p ON p.id = v.product_id
            LEFT JOIN batches b ON b.variant_id = v.id AND b.status = 'ACTIVE' AND b.sell_until >= ${toDay(today)}
            LEFT JOIN stock_levels l ON l.batch_id = b.id
            WHERE v.archived_at IS NULL AND p.status = 'PUBLISHED'
            GROUP BY v.id, v.low_stock_level HAVING units <= low ORDER BY units, v.id LIMIT 100`,
          db.batch.findMany({
            where: { status: { not: "RECALLED" }, expiresOn: { lte: addDays(today, nearExpiryDays) }, levels: { some: { onHand: { gt: 0 } } } },
            include,
            orderBy: { expiresOn: "asc" },
            take: 100,
          }),
          db.jobRun.findUnique({ where: { name: "stock-check" } }),
        ]);
        const variants = await db.productVariant.findMany({ where: { id: { in: lowRows.map(({ id }) => id) } }, select: { ...variant.select, id: true, lowStockLevel: true } });
        return {
          low: lowRows.flatMap(({ id, units }) => {
            const row = variants.find((item) => item.id === BigInt(id));
            return row ? [{ variant: showVariant(row), sellable: Number(units), lowStockLevel: row.lowStockLevel }] : [];
          }),
          nearExpiry: near.map(show),
          check: check?.finishedAt ? { finishedAt: check.finishedAt.toISOString(), differences: (check.result as { differences?: unknown[] } | null)?.differences?.length ?? 0 } : null,
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/batches",
      summary: "List batches",
      access: read,
      query: z.object({ ...pageQuery, variantId: publicId.optional(), status: z.enum(BatchStatus).optional() }),
      responses: { 200: { description: "Batches, earliest expiry first", schema: listOf(batchView) } },
      async handler({ query }) {
        const { q, page, pageSize, status, variantId } = query;
        const where: Prisma.BatchWhereInput = {
          ...(status && { status }),
          ...(variantId && { variant: { publicId: variantId } }),
          ...(q && { OR: [{ batchNumber: { startsWith: q } }, { variant: { sku: { startsWith: q } } }, { variant: { product: { name: { contains: q } } } }] }),
        };
        const [rows, total] = await Promise.all([db.batch.findMany({ where, include, orderBy: [{ expiresOn: "asc" }, { id: "asc" }], ...pageOf(query) }), db.batch.count({ where })]);
        return { data: rows.map(show), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/batches/{id}",
      summary: "One batch with its stock movements",
      access: read,
      params: idParams,
      responses: { 200: { description: "The batch and its latest 200 movements", schema: batchDetail } },
      handler: ({ params }) => detail(db, params.id),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/batches",
      summary: "Receive a new batch",
      access: { kind: "staff", permission: "stock:create" },
      body: z
        .object({ variantId: publicId, batchNumber: text(60), manufacturedOn: dayInput, expiresOn: dayInput, mrpPaise: paise, quantity, reference: text(60).optional() })
        .refine(({ manufacturedOn, expiresOn }) => expiresOn > manufacturedOn, { path: ["expiresOn"], message: "The expiry date must be after the manufacturing date." }),
      responses: { 201: { description: "Received", schema: batchDetail } },
      handler: ({ staff, body, meta }) =>
        uniqueField("batchNumber", "This product already has a batch with this number. Add the units to that batch.", busyTransaction(db, async (tx) => {
          const { quantity: units, reference, variantId, ...data } = body;
          if (data.manufacturedOn > indiaDate()) throw fieldError("manufacturedOn", "The manufacturing date cannot be in the future.");
          const item = await tx.productVariant.findFirst({ where: { publicId: variantId, archivedAt: null }, select: { id: true, product: { select: { categories: true } } } });
          if (!item) throw fieldError("variantId", "Choose a product.");
          await lockVariant(tx, item.id);
          const highest = await highestRetailPrice(tx, item.id);
          if (data.mrpPaise < highest) throw fieldError("mrpPaise", `The selling price is ₹${highest / 100}, which is above this MRP. Lower the price first.`);
          const rule = (await loadShelfRules(tx))(item.product.categories.map(({ categoryId }) => categoryId));
          const warehouse = await tx.warehouse.findFirstOrThrow({ orderBy: { id: "asc" } });
          const batch = await tx.batch.create({
            data: { ...data, variantId: item.id, sellUntil: sellUntil(data.manufacturedOn, data.expiresOn, rule), levels: { create: { warehouseId: warehouse.id } } },
            include: { levels: true },
          });
          await recordMovement(tx, { levelId: batch.levels[0]!.id, type: "RECEIPT", quantity: units, reference: reference ?? null, staffId: staff.id });
          await writeAudit(tx, meta, {
            actor: staffActor(staff),
            action: "batch.received",
            entity: { type: "batch", id: batch.publicId },
            changes: { variant: variantId, batch: data.batchNumber, expiresOn: toDay(data.expiresOn), mrpPaise: data.mrpPaise, quantity: units },
          });
          return detail(tx, batch.publicId);
        })),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/batches/{id}/movements",
      summary: "Add or remove units with a reason",
      access: { kind: "staff", permission: "stock:update" },
      params: idParams,
      body: z
        .object({
          type: z.enum(["RECEIPT", "ADJUSTMENT", "DAMAGE"]),
          /** Positive adds units and negative removes them. */
          quantity: z.number().int().min(-1_000_000).max(1_000_000),
          reason: text(500),
          reference: text(60).optional(),
        })
        .superRefine((value, context) => {
          const wrong = (message: string) => context.addIssue({ code: "custom", path: ["quantity"], message });
          if (value.quantity === 0) wrong("Enter a quantity other than 0.");
          if (value.type === "RECEIPT" && value.quantity < 0) wrong("Received units must be a positive number.");
          if (value.type === "DAMAGE" && value.quantity > 0) wrong("Damaged units are removed, so use a negative number.");
        }),
      responses: { 200: { description: "Saved", schema: batchDetail } },
      handler: ({ staff, params, body, meta }) =>
        busyTransaction(db, async (tx) => {
          const batch = found(await tx.batch.findUnique({ where: { publicId: params.id }, include: { levels: true } }), "batch");
          if (batch.status === "RECALLED" && body.quantity > 0) throw new AppError("CONFLICT", "This batch was recalled, so units cannot be added.");
          await recordMovement(tx, { ...body, reference: body.reference ?? null, levelId: batch.levels[0]!.id, staffId: staff.id });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "stock.changed", entity: { type: "batch", id: params.id }, changes: { ...body } });
          return detail(tx, params.id);
        }),
    }),
    setBlocked("block"),
    setBlocked("unblock"),
    defineRoute({
      method: "get",
      path: "/v1/admin/recalls",
      summary: "List recalled batches",
      access: { kind: "staff", permission: "recalls:read" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: { 200: { description: "Recalls, latest first", schema: listOf(z.object({ id: publicId, reason: z.string(), by: z.string(), createdAt: dateTime, batch: batchView }).openapi("Recall")) } },
      async handler({ query }) {
        const [rows, total] = await Promise.all([
          db.recall.findMany({ include: { staff: { select: { name: true } }, batch: { include } }, orderBy: { id: "desc" }, ...pageOf(query) }),
          db.recall.count(),
        ]);
        return {
          data: rows.map((row) => ({ id: row.publicId, reason: row.reason, by: row.staff.name, createdAt: row.createdAt.toISOString(), batch: show(row.batch) })),
          meta: { page: query.page, pageSize: query.pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/recalls/{id}/orders",
      summary: "Orders that were sent units of a recalled batch, or still wait to be sent with them",
      access: { kind: "staff", permission: "recalls:read" },
      params: idParams,
      responses: {
        200: {
          description: "Everyone to tell. The whole list, because a recall concerns every buyer.",
          schema: z.object({
            data: z.array(
              z.object({ id: publicId, number: z.string(), sent: z.boolean(), quantity: z.number(), buyer: z.string(), email: z.string(), phone: z.string(), createdAt: dateTime }).openapi("RecalledOrder"),
            ),
          }),
        },
      },
      async handler({ params }) {
        const recall = found(await db.recall.findUnique({ where: { publicId: params.id }, include: { batch: { include: { levels: true } } } }), "recall");
        const levelId = { in: recall.batch.levels.map(({ id }) => id) };
        const orderFields = { addresses: { where: { kind: "SHIPPING" } } } as const;
        const [sent, held] = await Promise.all([
          db.orderItemBatch.findMany({ where: { levelId }, include: { orderItem: { include: { order: { include: orderFields } } } }, orderBy: { id: "desc" } }),
          db.stockReservation.findMany({ where: { levelId, status: { in: ["ACTIVE", "CONFIRMED"] } } }),
        ]);
        const waiting = await db.order.findMany({ where: { reservationRef: { in: held.map(({ reference }) => reference) } }, include: orderFields, orderBy: { id: "desc" } });
        const rows = [
          ...waiting.map((order) => ({ order, sent: false, quantity: held.filter(({ reference }) => reference === order.reservationRef).reduce((sum, row) => sum + row.quantity, 0) })),
          ...sent.map(({ orderItem, quantity }) => ({ order: orderItem.order, sent: true, quantity })),
        ];
        return {
          data: rows.map(({ order, ...row }) => ({
            ...row, id: order.publicId, number: order.number, buyer: order.businessName ?? order.addresses[0]!.name, email: order.email, phone: order.phone, createdAt: order.createdAt.toISOString(),
          })),
        };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/recalls",
      summary: "Recall a batch. It can never be sold again.",
      access: { kind: "staff", permission: "recalls:create", recentTwoFactor: true },
      body: z.object({ batchId: publicId, reason: text(1000) }),
      responses: { 201: { description: "Recalled", schema: batchDetail } },
      handler: ({ staff, body, meta }) =>
        db.$transaction(async (tx) => {
          const batch = found(await tx.batch.findUnique({ where: { publicId: body.batchId } }), "batch");
          const changed = await tx.batch.updateMany({ where: { id: batch.id, status: { not: "RECALLED" } }, data: { status: "RECALLED" } });
          if (!changed.count) throw new AppError("CONFLICT", "This batch has already been recalled.");
          await tx.recall.create({ data: { batchId: batch.id, reason: body.reason, staffId: staff.id } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "batch.recalled", entity: { type: "batch", id: body.batchId }, changes: { reason: body.reason, status: { from: batch.status, to: "RECALLED" } } });
          return detail(tx, body.batchId);
        }),
    }),
  ];
}
