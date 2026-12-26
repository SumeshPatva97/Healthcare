import { idParams, optionalText, publicId, slug, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { BrandOwnership, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, staffActor, uniqueField } from "../access/actor.js";
import { diff, writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { refreshSellUntil } from "../stock/shelf-life.js";
import { REQUIRABLE_DOCUMENTS, REQUIRABLE_FIELDS, type RequirableDocument, type RequirableField } from "./requirements.js";

const brandView = z
  .object({ id: publicId, name: z.string(), slug: z.string(), ownership: z.enum(BrandOwnership), archived: z.boolean(), productCount: z.number() })
  .openapi("Brand");
const brandInput = z.object({ name: text(120), slug, ownership: z.enum(BrandOwnership) });
const brandCount = { _count: { select: { products: true } } } as const;
const showBrand = (row: Prisma.BrandGetPayload<{ include: typeof brandCount }>) => ({ ...row, id: row.publicId, archived: row.archivedAt !== null, productCount: row._count.products });

const shelfPercent = z.number().int().min(0).max(90).nullable();
const shelfDays = z.number().int().min(0).max(365).nullable();
const categoryView = z
  .object({
    id: publicId,
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    parentId: publicId.nullable(),
    position: z.number(),
    /** Empty means the parent's limits, or the general ones. */
    minShelfPercent: shelfPercent,
    minShelfDays: shelfDays,
    archived: z.boolean(),
    productCount: z.number(),
  })
  .openapi("Category");
const categoryInput = z.object({
  name: text(120),
  slug,
  /** Left as it is when missing. */
  description: optionalText(2000).optional(),
  parentId: publicId.nullable(),
  position: z.number().int().min(0).max(10_000),
  minShelfPercent: shelfPercent,
  minShelfDays: shelfDays,
});
const categoryInclude = { parent: { select: { publicId: true } }, _count: { select: { products: true } } } satisfies Prisma.CategoryInclude;
const showCategory = (row: Prisma.CategoryGetPayload<{ include: typeof categoryInclude }>) => ({
  ...row, id: row.publicId, parentId: row.parent?.publicId ?? null, archived: row.archivedAt !== null, productCount: row._count.products,
});

const attributeView = z.object({ id: publicId, name: z.string(), values: z.array(z.object({ id: publicId, value: z.string() })) }).openapi("Attribute");
const attributeInclude = { values: { orderBy: { value: "asc" } } } satisfies Prisma.AttributeInclude;
const showAttribute = (row: Prisma.AttributeGetPayload<{ include: typeof attributeInclude }>) => ({
  id: row.publicId, name: row.name, values: row.values.map((item) => ({ id: item.publicId, value: item.value })),
});

const FIELDS = Object.keys(REQUIRABLE_FIELDS) as [RequirableField, ...RequirableField[]];
const DOCUMENTS = Object.keys(REQUIRABLE_DOCUMENTS) as [RequirableDocument, ...RequirableDocument[]];
const requirements = { fields: z.array(z.enum(FIELDS)), documents: z.array(z.enum(DOCUMENTS)) };
const classView = z.object({ key: z.string(), name: z.string(), herbal: z.boolean(), ...requirements }).openapi("RegulatoryClass");
const showClass = ({ key, name, herbal, requirements: rows }: Prisma.RegulatoryClassGetPayload<{ include: { requirements: true } }>) => {
  const keys = new Set(rows.map((row) => row.key));
  return { key, name, herbal, fields: FIELDS.filter((item) => keys.has(item)), documents: DOCUMENTS.filter((item) => keys.has(item)) };
};

const DEPTH = 3;

export function taxonomyRoutes({ db }: Services): RouteDefinition[] {
  const read = { kind: "staff", permission: "products:read" } as const;
  const create = { kind: "staff", permission: "products:create" } as const;
  const update = { kind: "staff", permission: "products:update" } as const;
  const archive = { kind: "staff", permission: "products:delete" } as const;
  const SAME_NAME = "Another one already uses this name or address.";

  /** Keeps the tree free of loops and at most three levels deep. */
  async function findParent(tx: Transaction, id: string | null, self?: bigint): Promise<bigint | null> {
    if (!id) return null;
    const rows = await tx.category.findMany({ select: { id: true, publicId: true, parentId: true } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const parent = rows.find((row) => row.publicId === id);
    if (!parent) throw fieldError("parentId", "Choose a parent category.");
    let above = 0;
    for (let row: typeof parent | undefined = parent; row; row = row.parentId === null ? undefined : byId.get(row.parentId)) {
      if (row.id === self) throw fieldError("parentId", "A category cannot sit inside itself.");
      above++;
    }
    const height = (of: bigint): number => 1 + Math.max(0, ...rows.filter((row) => row.parentId === of).map((row) => height(row.id)));
    if (above + (self === undefined ? 1 : height(self)) > DEPTH) throw fieldError("parentId", `Categories can be ${DEPTH} levels deep.`);
    return parent.id;
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/brands",
      summary: "List brands",
      access: read,
      responses: { 200: { description: "Every brand", schema: z.object({ data: z.array(brandView) }) } },
      handler: async () => ({ data: (await db.brand.findMany({ include: brandCount, orderBy: { name: "asc" } })).map(showBrand) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/brands",
      summary: "Add a brand",
      access: create,
      body: brandInput,
      responses: { 201: { description: "Added", schema: brandView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("name", SAME_NAME, db.$transaction(async (tx) => {
          const row = await tx.brand.create({ data: body, include: brandCount });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "brand.created", entity: { type: "brand", id: row.publicId } });
          return showBrand(row);
        })),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/brands/{id}",
      summary: "Change a brand",
      access: update,
      params: idParams,
      body: brandInput,
      responses: { 200: { description: "Saved", schema: brandView } },
      handler: ({ staff, params, body, meta }) =>
        uniqueField("name", SAME_NAME, db.$transaction(async (tx) => {
          const before = found(await tx.brand.findUnique({ where: { publicId: params.id } }), "brand");
          const row = await tx.brand.update({ where: { id: before.id }, data: body, include: brandCount });
          // Products keep a copy of the name for search.
          if (body.name !== before.name) await tx.product.updateMany({ where: { brandId: before.id }, data: { brandName: body.name } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "brand.changed", entity: { type: "brand", id: params.id }, changes: diff({ name: before.name, slug: before.slug, ownership: before.ownership }, body) ?? {} });
          return showBrand(row);
        })),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/categories",
      summary: "List categories",
      access: read,
      responses: { 200: { description: "Every category", schema: z.object({ data: z.array(categoryView) }) } },
      handler: async () => ({ data: (await db.category.findMany({ include: categoryInclude, orderBy: [{ position: "asc" }, { name: "asc" }] })).map(showCategory) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/categories",
      summary: "Add a category",
      access: create,
      body: categoryInput,
      responses: { 201: { description: "Added", schema: categoryView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("slug", SAME_NAME, db.$transaction(async (tx) => {
          const row = await tx.category.create({ data: { ...body, parentId: await findParent(tx, body.parentId) }, include: categoryInclude });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "category.created", entity: { type: "category", id: row.publicId } });
          return showCategory(row);
        })),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/categories/{id}",
      summary: "Change a category. New shelf life limits apply to existing batches at once.",
      access: update,
      params: idParams,
      body: categoryInput,
      responses: { 200: { description: "Saved", schema: categoryView } },
      handler: ({ staff, params, body, meta }) =>
        uniqueField("slug", SAME_NAME, busyTransaction(db, async (tx) => {
          const before = showCategory(found(await tx.category.findUnique({ where: { publicId: params.id }, include: categoryInclude }), "category"));
          const { id: dbId } = await tx.category.findUniqueOrThrow({ where: { publicId: params.id }, select: { id: true } });
          const row = await tx.category.update({ where: { id: dbId }, data: { ...body, parentId: await findParent(tx, body.parentId, dbId) }, include: categoryInclude });
          const changes = diff({ name: before.name, slug: before.slug, description: before.description, parentId: before.parentId, position: before.position, minShelfPercent: before.minShelfPercent, minShelfDays: before.minShelfDays }, body);
          if (changes && ("parentId" in changes || "minShelfPercent" in changes || "minShelfDays" in changes)) await refreshSellUntil(tx);
          if (changes) await writeAudit(tx, meta, { actor: staffActor(staff), action: "category.changed", entity: { type: "category", id: params.id }, changes });
          return showCategory(row);
        })),
    }),
    ...(["brands", "categories"] as const).map((kind) =>
      defineRoute({
        method: "put",
        path: `/v1/admin/${kind}/{id}/archived`,
        summary: `Hide one of the ${kind} from the store, or show it again`,
        access: archive,
        params: idParams,
        body: z.object({ archived: z.boolean() }),
        responses: { 204: { description: "Saved" } },
        handler: ({ staff, params, body, meta }) =>
          db.$transaction(async (tx) => {
            const name = kind === "brands" ? "brand" : "category";
            const where = { where: { publicId: params.id }, select: { id: true } };
            const { id } = found<{ id: bigint }>(kind === "brands" ? await tx.brand.findUnique(where) : await tx.category.findUnique(where), name);
            const inUse = body.archived && (await tx.product.count({ where: { status: "PUBLISHED", ...(kind === "brands" ? { brandId: id } : { categories: { some: { categoryId: id } } }) } }));
            if (inUse) throw new AppError("CONFLICT", `${inUse} published ${inUse === 1 ? "product uses" : "products use"} this ${name}. Move or archive them first.`);
            if (name === "category" && body.archived && (await tx.category.count({ where: { parentId: id, archivedAt: null } }))) {
              throw new AppError("CONFLICT", "This category has subcategories. Archive or move them first.");
            }
            const data = { where: { id }, data: { archivedAt: body.archived ? new Date() : null } };
            await (kind === "brands" ? tx.brand.update(data) : tx.category.update(data));
            await writeAudit(tx, meta, { actor: staffActor(staff), action: `${name}.${body.archived ? "archived" : "restored"}`, entity: { type: name, id: params.id } });
          }),
      }),
    ),
    defineRoute({
      method: "get",
      path: "/v1/admin/attributes",
      summary: "List what variants can differ in, such as Flavour",
      access: read,
      responses: { 200: { description: "Attributes with their values", schema: z.object({ data: z.array(attributeView) }) } },
      handler: async () => ({ data: (await db.attribute.findMany({ include: attributeInclude, orderBy: { name: "asc" } })).map(showAttribute) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/attributes",
      summary: "Add an attribute",
      access: create,
      body: z.object({ name: text(80) }),
      responses: { 201: { description: "Added", schema: attributeView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("name", SAME_NAME, db.$transaction(async (tx) => {
          const row = await tx.attribute.create({ data: body, include: attributeInclude });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "attribute.created", entity: { type: "attribute", id: row.publicId } });
          return showAttribute(row);
        })),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/attributes/{id}/values",
      summary: "Add a value to an attribute",
      access: create,
      params: idParams,
      body: z.object({ value: text(80) }),
      responses: { 201: { description: "Added", schema: attributeView } },
      handler: ({ staff, params, body, meta }) =>
        uniqueField("value", "This value has already been added.", db.$transaction(async (tx) => {
          const row = found(await tx.attribute.findUnique({ where: { publicId: params.id } }), "attribute");
          await tx.attributeValue.create({ data: { ...body, attributeId: row.id } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "attribute.value_added", entity: { type: "attribute", id: params.id }, changes: { ...body } });
          return showAttribute(await tx.attribute.findUniqueOrThrow({ where: { id: row.id }, include: attributeInclude }));
        })),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/regulatory-classes",
      summary: "Classifications and what each one needs before publishing",
      access: read,
      responses: { 200: { description: "Every classification", schema: z.object({ data: z.array(classView) }) } },
      handler: async () => ({ data: (await db.regulatoryClass.findMany({ include: { requirements: true }, orderBy: { id: "asc" } })).map(showClass) }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/regulatory-classes/{key}/requirements",
      summary: "Change what a classification needs. Published products stay published.",
      access: { kind: "staff", permission: "compliance:update" },
      params: z.object({ key: z.string().max(40) }),
      body: z.object(requirements),
      responses: { 200: { description: "Saved", schema: classView } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const row = found(await tx.regulatoryClass.findUnique({ where: { key: params.key }, include: { requirements: true } }), "classification");
          await tx.classRequirement.deleteMany({ where: { classId: row.id } });
          await tx.classRequirement.createMany({
            data: [
              ...[...new Set(body.fields)].map((key) => ({ classId: row.id, kind: "FIELD" as const, key })),
              ...[...new Set(body.documents)].map((key) => ({ classId: row.id, kind: "DOCUMENT" as const, key })),
            ],
          });
          const { fields, documents } = showClass(row);
          await writeAudit(tx, meta, {
            actor: staffActor(staff),
            action: "classification.requirements_changed",
            entity: { type: "classification", id: params.key },
            changes: { before: { fields, documents }, after: body },
          });
          return showClass(await tx.regulatoryClass.findUniqueOrThrow({ where: { id: row.id }, include: { requirements: true } }));
        }),
    }),
  ];
}
