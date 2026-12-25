import { dateTime, idParams, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, Reply, type RouteDefinition } from "../../http/routes.js";
import { ImportStatus, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { found, staffActor } from "../access/actor.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";
import { cleanFileName, requireFile } from "../documents/upload.js";
import { checkImport, type CheckedRow, type ImportProduct } from "./import-check.js";
import { importTemplate, readImportFile } from "./import-file.js";
import { freeSlug } from "./product-routes.js";

const jobView = z
  .object({
    id: publicId,
    fileName: z.string(),
    status: z.enum(ImportStatus),
    rowCount: z.number(),
    errorCount: z.number(),
    /** Rows that would be added now. A product with a mistake in any row is left out whole. */
    importCount: z.number(),
    createdBy: z.string(),
    createdAt: dateTime,
    rows: z.array(
      z.object({
        line: z.number(), product: z.string(), variant: z.string(), sku: z.string(), willImport: z.boolean(),
        errors: z.array(z.object({ column: z.string(), message: z.string() })),
      }),
    ),
  })
  .openapi("ProductImport");
const include = { createdBy: { select: { name: true } } } satisfies Prisma.ImportJobInclude;

function show(job: Prisma.ImportJobGetPayload<{ include: typeof include }>) {
  const rows = job.rows as unknown as CheckedRow[];
  return {
    ...job,
    id: job.publicId,
    importCount: rows.filter(({ willImport }) => willImport).length,
    createdBy: job.createdBy.name,
    createdAt: job.createdAt.toISOString(),
    rows: rows.map(({ line, values, errors, willImport }) => ({ line, product: values.product ?? "", variant: values.variant ?? "", sku: values.sku ?? "", errors, willImport })),
  };
}

async function addProduct(tx: Transaction, product: ImportProduct, lists: { retail: bigint; wholesale: bigint }) {
  const { id } = await tx.product.create({
    data: {
      ...product.details,
      slug: await freeSlug(tx, product.details.name),
      compliance: { create: product.compliance },
      categories: { create: product.categoryIds.map((categoryId) => ({ categoryId })) },
      nutrients: { create: product.nutrients.map((row, position) => ({ ...row, position })) },
      ingredients: { create: product.ingredients.map((row, position) => ({ ...row, position })) },
    },
  });
  for (const [position, { data, retailPaise, wholesalePaise }] of product.variants.entries()) {
    const prices = [
      ...(retailPaise ? [{ priceListId: lists.retail, minQuantity: 1, pricePaise: retailPaise }] : []),
      ...(wholesalePaise ? [{ priceListId: lists.wholesale, minQuantity: 1, pricePaise: wholesalePaise }] : []),
    ];
    await tx.productVariant.create({ data: { ...data, productId: id, position, prices: { create: prices } } });
  }
}

const canSetPrices = (staff: StaffPrincipal) => staff.permissions.has("pricing:update");

export function importRoutes({ db }: Services): RouteDefinition[] {
  const create = { kind: "staff", permission: "products:create" } as const;
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/product-imports/template",
      summary: "A CSV file with every column and one example row",
      access: create,
      responses: { 200: { description: "The file" } },
      handler({ res }) {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="healtheasy-products.csv"');
        return new Reply(200, Buffer.from(importTemplate()));
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/product-imports",
      summary: "Check an Excel or CSV file. Nothing is added yet.",
      access: create,
      rawBodyLimit: "2mb",
      query: z.object({ fileName: text(150) }),
      responses: { 201: { description: "The preview, with every problem by row", schema: jobView } },
      async handler({ staff, query, req, meta }) {
        const raw = await readImportFile(requireFile(req.body));
        const { rows, errorCount } = await checkImport(db, raw, { canSetPrices: canSetPrices(staff) });
        return db.$transaction(async (tx) => {
          const job = await tx.importJob.create({
            data: { fileName: cleanFileName(query.fileName), rows: rows as unknown as Prisma.InputJsonArray, rowCount: rows.length, errorCount, createdById: staff.id },
            include,
          });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "product_import.checked", entity: { type: "product_import", id: job.publicId }, changes: { rows: rows.length, errors: errorCount } });
          return show(job);
        });
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/product-imports/{id}",
      summary: "The preview or result of an import",
      access: create,
      params: idParams,
      responses: { 200: { description: "The import", schema: jobView } },
      handler: async ({ params }) => show(found(await db.importJob.findUnique({ where: { publicId: params.id }, include }), "import")),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/product-imports/{id}/apply",
      summary: "Add the products as drafts. With mistakes in the file, nothing is added unless those products are skipped by choice.",
      access: create,
      params: idParams,
      body: z.object({ skipErrors: z.boolean() }),
      responses: { 200: { description: "Added", schema: jobView } },
      async handler({ staff, params, body, meta }) {
        const { added, job } = await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM import_jobs WHERE public_id = ${params.id} FOR UPDATE`;
            const before = found(await tx.importJob.findUnique({ where: { publicId: params.id } }), "import");
            if (before.status !== "READY") throw new AppError("CONFLICT", "This import has already been finished.");
            // The catalogue may have changed since the preview, so every row is checked again.
            const { rows, products, errorCount } = await checkImport(tx, before.rows as unknown as CheckedRow[], { canSetPrices: canSetPrices(staff) });
            const go = products.length > 0 && (errorCount === 0 || body.skipErrors);
            if (go) {
              const lists = await tx.priceList.findMany({ where: { defaultFor: { not: null } } });
              const list = (kind: "RETAIL" | "WHOLESALE") => lists.find(({ defaultFor }) => defaultFor === kind)!.id;
              for (const product of products) await addProduct(tx, product, { retail: list("RETAIL"), wholesale: list("WHOLESALE") });
              await writeAudit(tx, meta, { actor: staffActor(staff), action: "product_import.applied", entity: { type: "product_import", id: params.id }, changes: { products: products.length, rowsSkipped: rows.filter((row) => !row.willImport).length } });
            }
            const data = { rows: rows as unknown as Prisma.InputJsonArray, errorCount, ...(go && { status: "APPLIED" as const, appliedAt: new Date() }) };
            return { added: go, job: await tx.importJob.update({ where: { id: before.id }, data, include }) };
          },
          { timeout: 60_000 },
        );
        if (!added) throw new AppError("CONFLICT", job.errorCount ? `${job.errorCount} rows have mistakes. Correct the file, or choose to skip those products.` : "There is nothing to add.");
        return show(job);
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/product-imports/{id}/cancel",
      summary: "Close an import without adding anything",
      access: create,
      params: idParams,
      responses: { 200: { description: "Closed", schema: jobView } },
      handler: ({ params, staff, meta }) =>
        db.$transaction(async (tx) => {
          const changed = await tx.importJob.updateMany({ where: { publicId: params.id, status: "READY" }, data: { status: "CANCELLED" } });
          const job = found(await tx.importJob.findUnique({ where: { publicId: params.id }, include }), "import");
          if (!changed.count) throw new AppError("CONFLICT", "This import has already been finished.");
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "product_import.cancelled", entity: { type: "product_import", id: params.id } });
          return show(job);
        }),
    }),
  ];
}
