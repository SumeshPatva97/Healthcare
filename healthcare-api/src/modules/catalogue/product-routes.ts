import { dateTime, day, dayInput, idParams, listOf, orNull, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { ApprovalDecision, ProductDocumentKind, ProductStatus, type Prisma } from "../../generated/prisma/client.js";
import { toDay } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor } from "../access/actor.js";
import type { Permission } from "../access/catalogue.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { diff, writeAudit, type RequestMeta } from "../audit/audit.js";
import { fieldError, isDuplicate } from "../customers/helpers.js";
import { createDocumentLinks, documentLinkQuery, documentLinkView } from "../documents/links.js";
import { checkDocument, storeDocument } from "../documents/upload.js";
import { imageView, showImage, storeImage } from "../media/routes.js";
import { highestRetailPrice, lockVariant } from "../pricing/prices.js";
import { refreshSellUntil } from "../stock/shelf-life.js";
import { sellableUnits } from "../stock/stock.js";
import { productInput, toSlug, variantInput } from "./product-input.js";
import { gateInclude, missingForPublishing, type GateProduct } from "./requirements.js";

const named = z.object({ id: publicId, name: z.string() });
const missingView = z.array(z.object({ key: z.string(), label: z.string() }));
const summaryView = z
  .object({
    id: publicId,
    name: z.string(),
    brand: z.string(),
    classification: z.string(),
    status: z.enum(ProductStatus),
    image: orNull(imageView),
    variantCount: z.number(),
    sellable: z.number(),
    updatedAt: dateTime,
  })
  .openapi("ProductSummary");

const nullable = z.string().nullable();
const variantView = z.object({
  id: publicId,
  sku: z.string(),
  barcode: nullable,
  name: z.string(),
  netQuantity: z.string(),
  weightGrams: z.number(),
  mrpPaise: z.number(),
  wholesaleMinQuantity: z.number(),
  wholesaleMultiple: z.number(),
  lowStockLevel: z.number(),
  position: z.number(),
  archived: z.boolean(),
  hasRetailPrice: z.boolean(),
  attributes: z.array(z.object({ valueId: publicId, name: z.string(), value: z.string() })),
}).openapi("ProductVariant");
const detailView = z
  .object({
    id: publicId,
    version: z.number(),
    status: z.enum(ProductStatus),
    name: z.string(),
    slug: z.string(),
    brand: named,
    classification: z.object({ key: z.string(), name: z.string(), herbal: z.boolean() }),
    taxClass: z.object({ id: publicId, name: z.string(), hsnCode: z.string() }).nullable(),
    categories: z.array(named),
    summary: nullable,
    description: nullable,
    searchKeywords: nullable,
    images: z.array(imageView),
    compliance: z.object({
      usage: nullable, warnings: nullable, allergens: nullable, storage: nullable, bestBefore: nullable, servingSize: nullable, licenceNumber: nullable,
      manufacturerName: nullable, manufacturerAddress: nullable, marketerName: nullable, marketerAddress: nullable, countryOfOrigin: nullable,
      containsScheduleE1: z.boolean().nullable(),
    }),
    nutrients: z.array(z.object({ name: z.string(), per100: nullable, perServing: nullable })),
    ingredients: z.array(z.object({ name: z.string(), quantity: nullable })),
    variants: z.array(variantView),
    documents: z.array(z.object({ id: publicId, kind: z.enum(ProductDocumentKind), fileName: z.string(), sizeBytes: z.number(), expiresOn: day.nullable(), createdAt: dateTime })),
    /** What still stops this product from being published. */
    missing: missingView,
    history: z.array(z.object({ decision: z.enum(ApprovalDecision), note: nullable, by: z.string(), createdAt: dateTime })),
    publishedAt: dateTime.nullable(),
    updatedAt: dateTime,
  })
  .openapi("Product");

const EMPTY_COMPLIANCE = {
  usage: null, warnings: null, allergens: null, storage: null, bestBefore: null, servingSize: null, licenceNumber: null, manufacturerName: null,
  manufacturerAddress: null, marketerName: null, marketerAddress: null, countryOfOrigin: null, containsScheduleE1: null,
};

function show(row: GateProduct & { approvals: { decision: ApprovalDecision; note: string | null; createdAt: Date; staff: { name: string } }[] }) {
  return {
    ...row,
    id: row.publicId,
    brand: { id: row.brand.publicId, name: row.brand.name },
    classification: row.regulatoryClass,
    taxClass: row.taxClass && { ...row.taxClass, id: row.taxClass.publicId },
    categories: row.categories.map(({ category }) => ({ id: category.publicId, name: category.name })),
    images: row.media.map(({ asset }) => showImage(asset)),
    compliance: row.compliance ?? EMPTY_COMPLIANCE,
    variants: row.variants.map((variant) => ({
      ...variant,
      id: variant.publicId,
      archived: variant.archivedAt !== null,
      hasRetailPrice: variant.prices.some(({ priceList }) => priceList.defaultFor === "RETAIL"),
      attributes: variant.attributeValues.map(({ value }) => ({ valueId: value.publicId, name: value.attribute.name, value: value.value })),
    })),
    documents: row.documents.map((item) => ({ ...item, id: item.publicId, expiresOn: item.expiresOn && toDay(item.expiresOn), createdAt: item.createdAt.toISOString() })),
    missing: missingForPublishing(row),
    history: row.approvals.map(({ staff, createdAt, ...item }) => ({ ...item, by: staff.name, createdAt: createdAt.toISOString() })),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const detailInclude = { ...gateInclude, approvals: { include: { staff: { select: { name: true } } }, orderBy: { id: "desc" }, take: 50 } } satisfies Prisma.ProductInclude;

const lockProduct = (tx: Transaction, id: string) => tx.$queryRaw`SELECT id FROM products WHERE public_id = ${id} FOR UPDATE`;

function assertComplete(product: GateProduct) {
  const missing = missingForPublishing(product);
  if (missing.length) throw new AppError("CONFLICT", `This product is not ready. Still needed: ${missing.map(({ label }) => label).join(", ")}.`);
}

/** Turns a broken unique rule into a message beside the right field. */
async function uniqueSku<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const barcode = /barcode/i.test(JSON.stringify((error as { meta?: unknown }).meta ?? "") + String((error as Error).message));
    throw barcode ? fieldError("barcode", "Another variant has this barcode.") : fieldError("sku", "Another variant has this SKU.");
  }
}

export function productRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  const links = createDocumentLinks(services);
  const read = { kind: "staff", permission: "products:read" } as const;
  const update = { kind: "staff", permission: "products:update" } as const;
  const documentParams = z.object({ id: publicId, documentId: publicId });

  const load = async (tx: Transaction, id: string) => found(await tx.product.findUnique({ where: { publicId: id }, include: detailInclude }), "product");

  /**
   * Every change to a product goes through here: the product is locked, the change is recorded, and a published product
   * may be changed only by someone who could approve it and must still be complete afterwards (A-029).
   */
  async function change(
    context: { staff: StaffPrincipal; meta: RequestMeta; id: string; version?: number; action: string },
    work: (tx: Transaction, product: GateProduct) => Promise<Record<string, unknown> | void>,
  ) {
    const { staff, meta, id, version, action } = context;
    return busyTransaction(db, async (tx) => {
      await lockProduct(tx, id);
      const before = await load(tx, id);
      if (version !== undefined && version !== before.version) throw new AppError("CONFLICT", STALE);
      if (before.status === "ARCHIVED") throw new AppError("CONFLICT", "This product is archived. Restore it before changing it.");
      if (before.status === "PUBLISHED" && !staff.permissions.has("products:approve")) {
        throw new AppError("FORBIDDEN", "This product is on sale. Only someone who can approve products may change it.");
      }
      const changes = await work(tx, before);
      await tx.product.update({ where: { id: before.id }, data: { version: { increment: 1 } } });
      const after = await load(tx, id);
      if (before.status === "PUBLISHED") assertComplete(after);
      await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "product", id }, ...(changes && { changes }) });
      return show(after);
    });
  }

  type Step = { path: string; permission: Permission; summary: string; from: ProductStatus[]; to: ProductStatus; decision: ApprovalDecision; complete?: boolean; needsNote?: boolean };
  const STEPS: Step[] = [
    { path: "submit", permission: "products:update", summary: "Send a draft for compliance review", from: ["DRAFT"], to: "IN_REVIEW", decision: "SUBMITTED", complete: true },
    { path: "approve", permission: "products:approve", summary: "Approve and publish a product", from: ["IN_REVIEW"], to: "PUBLISHED", decision: "APPROVED", complete: true },
    { path: "return", permission: "products:approve", summary: "Return a product to draft with a reason", from: ["IN_REVIEW"], to: "DRAFT", decision: "RETURNED", needsNote: true },
    { path: "archive", permission: "products:delete", summary: "Remove a product from the store. Past orders keep it.", from: ["DRAFT", "IN_REVIEW", "PUBLISHED"], to: "ARCHIVED", decision: "ARCHIVED" },
    { path: "restore", permission: "products:update", summary: "Bring an archived product back as a draft", from: ["ARCHIVED"], to: "DRAFT", decision: "RESTORED" },
  ];
  const step = ({ path, permission, summary, from, to, decision, complete, needsNote }: Step) =>
    defineRoute({
      method: "post",
      path: `/v1/admin/products/{id}/${path}`,
      summary,
      access: { kind: "staff", permission },
      params: idParams,
      body: z.object({
        /** The version the person was looking at, so nobody approves something they have not seen. */
        version: z.number().int(),
        note: needsNote ? text(1000) : text(1000).optional(),
      }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params: { id }, body: { version, note }, meta }) =>
        busyTransaction(db, async (tx) => {
          await lockProduct(tx, id);
          const before = await load(tx, id);
          if (before.version !== version || !from.includes(before.status)) throw new AppError("CONFLICT", STALE);
          if (complete) assertComplete(before);
          await tx.product.update({ where: { id: before.id }, data: { status: to, version: { increment: 1 }, ...(to === "PUBLISHED" && { publishedAt: new Date() }) } });
          await tx.productApproval.create({ data: { productId: before.id, staffId: staff.id, decision, note: note ?? null } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: `product.${decision.toLowerCase()}`, entity: { type: "product", id }, changes: { status: { from: before.status, to }, note } });
          return show(await load(tx, id));
        }),
    });

  /** Looks up every public ID in one place and reports the first that does not exist. */
  async function references(tx: Transaction, body: z.output<typeof productInput>) {
    const ids = { publicId: { in: body.categoryIds } };
    const [brand, regulatoryClass, taxClass, categories, assets] = await Promise.all([
      tx.brand.findUnique({ where: { publicId: body.brandId } }),
      tx.regulatoryClass.findUnique({ where: { key: body.classKey } }),
      body.taxClassId ? tx.taxClass.findUnique({ where: { publicId: body.taxClassId } }) : null,
      tx.category.findMany({ where: ids }),
      tx.mediaAsset.findMany({ where: { publicId: { in: body.imageIds } } }),
    ]);
    if (!brand) throw fieldError("brandId", "Choose a brand.");
    if (!regulatoryClass) throw fieldError("classKey", "Choose a classification.");
    if (body.taxClassId && !taxClass) throw fieldError("taxClassId", "Choose an HSN code.");
    if (categories.length !== new Set(body.categoryIds).size) throw fieldError("categoryIds", "Choose categories from the list.");
    const byId = new Map(assets.map((asset) => [asset.publicId, asset.id]));
    if (byId.size !== new Set(body.imageIds).size) throw fieldError("imageIds", "One of these images no longer exists.");
    return { brand, regulatoryClass, taxClass, categories, assetIds: [...new Set(body.imageIds)].map((id) => byId.get(id)!) };
  }

  async function attributeValues(tx: Transaction, ids: string[]) {
    const rows = await tx.attributeValue.findMany({ where: { publicId: { in: ids } } });
    if (rows.length !== new Set(ids).size) throw fieldError("attributeValueIds", "Choose values from the list.");
    if (new Set(rows.map(({ attributeId }) => attributeId)).size !== rows.length) throw fieldError("attributeValueIds", "Choose one value for each attribute.");
    return rows.map(({ id }) => ({ valueId: id }));
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/products",
      summary: "List products",
      access: read,
      query: z.object({ ...pageQuery, status: z.enum(ProductStatus).optional(), brandId: publicId.optional(), categoryId: publicId.optional() }),
      responses: { 200: { description: "Products, latest change first", schema: listOf(summaryView) } },
      async handler({ query }) {
        const { q, page, pageSize, status, brandId, categoryId } = query;
        const where: Prisma.ProductWhereInput = {
          // Archived products are shown only when asked for.
          status: status ?? { not: "ARCHIVED" },
          ...(brandId && { brand: { publicId: brandId } }),
          ...(categoryId && { categories: { some: { category: { publicId: categoryId } } } }),
          ...(q && { OR: [{ name: { contains: q } }, { brandName: { contains: q } }, { variants: { some: { OR: [{ sku: { startsWith: q } }, { barcode: q }] } } }] }),
        };
        const [rows, total] = await Promise.all([
          db.product.findMany({
            where,
            include: { regulatoryClass: true, media: { include: { asset: true }, orderBy: { position: "asc" }, take: 1 }, variants: { where: { archivedAt: null }, select: { id: true } } },
            orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
            ...pageOf(query),
          }),
          db.product.count({ where }),
        ]);
        const units = await sellableUnits(db, rows.flatMap(({ variants }) => variants.map(({ id }) => id)));
        return {
          data: rows.map((row) => ({
            id: row.publicId,
            name: row.name,
            brand: row.brandName,
            classification: row.regulatoryClass.name,
            status: row.status,
            image: row.media[0] ? showImage(row.media[0].asset) : null,
            variantCount: row.variants.length,
            sellable: row.variants.reduce((sum, { id }) => sum + (units.get(id) ?? 0), 0),
            updatedAt: row.updatedAt.toISOString(),
          })),
          meta: { page, pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/products",
      summary: "Start a draft product",
      access: { kind: "staff", permission: "products:create" },
      body: productInput.pick({ name: true, brandId: true, classKey: true }),
      responses: { 201: { description: "The draft", schema: detailView } },
      handler: ({ staff, body, meta }) =>
        db.$transaction(async (tx) => {
          const brand = await tx.brand.findFirst({ where: { publicId: body.brandId, archivedAt: null } });
          if (!brand) throw fieldError("brandId", "Choose a brand.");
          const regulatoryClass = await tx.regulatoryClass.findUnique({ where: { key: body.classKey } });
          if (!regulatoryClass) throw fieldError("classKey", "Choose a classification.");
          const row = await tx.product.create({
            data: { name: body.name, slug: await freeSlug(tx, body.name), brandId: brand.id, brandName: brand.name, classId: regulatoryClass.id, compliance: { create: {} } },
          });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "product.created", entity: { type: "product", id: row.publicId } });
          return show(await load(tx, row.publicId));
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/products/{id}",
      summary: "One product with everything about it",
      access: read,
      params: idParams,
      responses: { 200: { description: "The product", schema: detailView } },
      handler: async ({ params }) => show(await load(db, params.id)),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/products/{id}",
      summary: "Save a product's details",
      access: update,
      params: idParams,
      body: productInput.extend({ version: z.number().int() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      async handler({ staff, params: { id }, body: { version, ...body }, meta }) {
        try {
          return await change({ staff, meta, id, version, action: "product.changed" }, async (tx, before) => {
            const { brand, regulatoryClass, taxClass, categories, assetIds } = await references(tx, body);
            const { name, slug, summary, description, searchKeywords, compliance, nutrients, ingredients } = body;
            const productId = before.id;
            await tx.product.update({
              where: { id: productId },
              data: {
                name, slug, summary, description, searchKeywords,
                brandId: brand.id, brandName: brand.name, classId: regulatoryClass.id, taxClassId: taxClass?.id ?? null,
                compliance: { upsert: { create: compliance, update: compliance } },
                categories: { deleteMany: {}, create: categories.map((row) => ({ categoryId: row.id })) },
                media: { deleteMany: {}, create: assetIds.map((assetId, position) => ({ assetId, position })) },
                nutrients: { deleteMany: {}, create: nutrients.map((row, position) => ({ ...row, position })) },
                ingredients: { deleteMany: {}, create: ingredients.map((row, position) => ({ ...row, position })) },
              },
            });
            const oldCategories = before.categories.map(({ category }) => category.publicId).sort().join();
            if (oldCategories !== [...new Set(body.categoryIds)].sort().join()) await refreshSellUntil(tx, productId);
            const json = (value: unknown) => JSON.stringify(value);
            const plain = <T extends object>(rows: T[], keys: (keyof T)[]) => json(rows.map((row) => keys.map((key) => row[key])));
            return {
              ...diff({ slug: before.slug, summary: before.summary, brandId: before.brand.publicId, classKey: before.regulatoryClass.key, taxClassId: before.taxClass?.publicId ?? null }, {
                slug, summary, brandId: body.brandId, classKey: body.classKey, taxClassId: body.taxClassId,
              }),
              ...diff({ ...(before.compliance ?? EMPTY_COMPLIANCE) } as Record<string, unknown>, compliance),
              // Long texts and lists are named, not copied.
              alsoChanged: [
                name !== before.name && "title",
                description !== before.description && "description",
                searchKeywords !== before.searchKeywords && "searchKeywords",
                oldCategories !== [...new Set(body.categoryIds)].sort().join() && "categories",
                json(before.media.map(({ asset }) => asset.publicId)) !== json(body.imageIds) && "images",
                plain(before.nutrients, ["name", "per100", "perServing"]) !== plain(nutrients, ["name", "per100", "perServing"]) && "nutrients",
                plain(before.ingredients, ["name", "quantity"]) !== plain(ingredients, ["name", "quantity"]) && "ingredients",
              ].filter(Boolean),
            };
          });
        } catch (error) {
          if (isDuplicate(error)) throw fieldError("slug", "Another product has this web address.");
          throw error;
        }
      },
    }),
    ...STEPS.map(step),

    defineRoute({
      method: "post",
      path: "/v1/admin/products/{id}/variants",
      summary: "Add a variant",
      access: update,
      params: idParams,
      body: variantInput,
      responses: { 201: { description: "Added", schema: detailView } },
      handler: ({ staff, params: { id }, body: { attributeValueIds, ...body }, meta }) =>
        uniqueSku(change({ staff, meta, id, action: "variant.created" }, async (tx, product) => {
          await tx.productVariant.create({ data: { ...body, productId: product.id, attributeValues: { create: await attributeValues(tx, attributeValueIds) } } });
          return { sku: body.sku, mrpPaise: body.mrpPaise };
        })),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/products/{id}/variants/{variantId}",
      summary: "Change a variant, or archive it",
      access: update,
      params: z.object({ id: publicId, variantId: publicId }),
      body: variantInput.safeExtend({ archived: z.boolean() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params: { id, variantId }, body: { attributeValueIds, archived, ...body }, meta }) =>
        uniqueSku(change({ staff, meta, id, action: "variant.changed" }, async (tx, product) => {
          const before = found(product.variants.find((variant) => variant.publicId === variantId), "variant");
          await lockVariant(tx, before.id);
          const highest = await highestRetailPrice(tx, before.id);
          if (body.mrpPaise < highest) throw fieldError("mrpPaise", `The selling price is ₹${highest / 100}, which is above this MRP. Lower the price first.`);
          await tx.productVariant.update({
            where: { id: before.id },
            data: {
              ...body,
              archivedAt: archived ? (before.archivedAt ?? new Date()) : null,
              attributeValues: { deleteMany: {}, create: await attributeValues(tx, attributeValueIds) },
            },
          });
          return { variant: variantId, ...diff({ ...before, archived: before.archivedAt !== null } as Record<string, unknown>, { ...body, archived }) };
        })),
    }),

    defineRoute({
      method: "post",
      path: "/v1/admin/products/{id}/images",
      summary: "Add a JPEG, PNG or WebP image to a product, up to 5 MB",
      access: update,
      rawBodyLimit: "5mb",
      params: idParams,
      query: z.object({ fileName: text(150), alt: text(300) }),
      responses: { 201: { description: "Added as the last image", schema: detailView } },
      async handler({ staff, params: { id }, query, req, meta }) {
        await load(db, id);
        const data = await storeImage(services, req.body, query);
        return change({ staff, meta, id, action: "product.image_added" }, async (tx, product) => {
          if (product.media.length >= 12) throw new AppError("CONFLICT", "A product can have 12 images.");
          const asset = await tx.mediaAsset.create({ data });
          await tx.productMedia.create({ data: { productId: product.id, assetId: asset.id, position: (product.media.at(-1)?.position ?? -1) + 1 } });
          return { image: asset.publicId };
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/products/{id}/documents",
      summary: "Add a PDF, JPEG or PNG document, up to 5 MB",
      access: update,
      rawBodyLimit: "5mb",
      params: idParams,
      query: z.object({ kind: z.enum(ProductDocumentKind, "Choose what this document is."), fileName: text(150), expiresOn: dayInput.optional() }),
      responses: { 201: { description: "Added", schema: detailView } },
      async handler({ staff, params: { id }, query, req, meta }) {
        const file = checkDocument(req.body, query.fileName);
        await load(db, id);
        const stored = await storeDocument(services, file);
        return change({ staff, meta, id, action: "product.document_added" }, async (tx, product) => {
          if (product.documents.length >= 30) throw new AppError("CONFLICT", "A product can have 30 documents.");
          const document = await tx.productDocument.create({ data: { ...stored, productId: product.id, kind: query.kind, expiresOn: query.expiresOn ?? null } });
          return { document: document.publicId, kind: query.kind };
        });
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/admin/products/{id}/documents/{documentId}",
      summary: "Remove a document from a product",
      access: update,
      params: documentParams,
      responses: { 200: { description: "Removed", schema: detailView } },
      handler: ({ staff, params: { id, documentId }, meta }) =>
        change({ staff, meta, id, action: "product.document_removed" }, async (tx, product) => {
          const document = found(product.documents.find((item) => item.publicId === documentId), "document");
          await tx.productDocument.delete({ where: { id: document.id } });
          return { document: documentId, kind: document.kind };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/products/{id}/documents/{documentId}/link",
      summary: "Create a one-minute link to a document, for the caller only",
      access: read,
      params: documentParams,
      responses: { 200: { description: "The link", schema: documentLinkView } },
      async handler({ staff, params: { id, documentId } }) {
        found((await load(db, id)).documents.find((item) => item.publicId === documentId), "document");
        return links.create(staff, documentId, `/v1/admin/products/${id}/documents/${documentId}/content`);
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/products/{id}/documents/{documentId}/content",
      summary: "Download a document through its link",
      access: read,
      params: documentParams,
      query: documentLinkQuery,
      responses: { 200: { description: "The file" } },
      async handler({ staff, params: { id, documentId }, query, res }) {
        const document = found((await load(db, id)).documents.find((item) => item.publicId === documentId), "document");
        return links.open(staff, document, query, res);
      },
    }),
  ];
}

/** A web address from the name, with a number when another product already uses it. */
export async function freeSlug(tx: Transaction, name: string): Promise<string> {
  const base = toSlug(name);
  const taken = new Set((await tx.product.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map(({ slug }) => slug));
  let slug = base;
  for (let number = 2; taken.has(slug); number++) slug = `${base}-${number}`;
  return slug;
}
