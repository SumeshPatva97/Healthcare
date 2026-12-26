import { dateTime, idParams, listOf, optionalText, orNull, pageOf, pageQuery, publicId, slug, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { PageKind, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, STALE, staffActor, uniqueField } from "../access/actor.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { imageView, showImage } from "../media/routes.js";
import { assertBlockReferences, blocksInput, blockView, resolveBlocks } from "./blocks.js";
import { pagePath } from "./pages.js";

/** The home page, and the texts customers agree to when they register. */
const FIXED = new Set(["home", "terms", "privacy-policy"]);
const PREVIEW_MS = 60 * 60_000;
const status = z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"]);
const summary = z.object({
  id: publicId,
  kind: z.enum(PageKind),
  slug: z.string(),
  path: z.string(),
  title: z.string(),
  status,
  /** True when the latest version is newer than the one visitors see. */
  hasNewerDraft: z.boolean(),
  publishedAt: dateTime.nullable(),
  scheduledAt: dateTime.nullable(),
  updatedAt: dateTime,
});
const summaryView = summary.openapi("PageSummary");
const detailView = summary
  .extend({
    latest: z.object({
      number: z.number(), title: z.string(), excerpt: z.string().nullable(), seoTitle: z.string().nullable(), seoDescription: z.string().nullable(),
      cover: orNull(imageView), blocks: z.array(blockView),
    }),
    publishedNumber: z.number().nullable(),
    scheduledNumber: z.number().nullable(),
    versions: z.array(z.object({ number: z.number(), title: z.string(), by: z.string().nullable(), createdAt: dateTime })),
  })
  .openapi("Page");

const contentInput = z.object({
  title: text(200),
  excerpt: optionalText(400),
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
  coverId: publicId.nullable(),
  blocks: blocksInput,
});
const versionNumber = z.number().int().min(1);
const include = {
  versions: { orderBy: { number: "desc" }, take: 100, include: { cover: true, staff: { select: { name: true } } } },
  publishedVersion: true,
  scheduledVersion: true,
} satisfies Prisma.PageInclude;
type Row = Prisma.PageGetPayload<{ include: typeof include }>;
/** Addresses the website uses itself. A page there would never be seen. */
const TAKEN = new Set(["account", "articles", "cart", "categories", "check-email", "checkout", "complaints", "confirm-email", "delivery", "design-system", "forgot-password", "login", "newsletter", "orders", "policies", "preview", "products", "register", "reset-password", "search", "two-factor", "verify-email"]);
function assertFree(kind: PageKind, address: string): void {
  if (kind === "PAGE" && TAKEN.has(address)) throw fieldError("slug", "The website already uses this address. Choose another.");
}

type ShortRow = Pick<Row, "publicId" | "kind" | "slug" | "archivedAt" | "publishedVersionId" | "publishedAt" | "scheduledAt"> & { versions: { id: bigint; title: string; createdAt: Date }[] };

function show(row: ShortRow) {
  const latest = row.versions[0]!;
  return {
    id: row.publicId,
    kind: row.kind,
    slug: row.slug,
    path: pagePath(row),
    title: latest.title,
    status: row.archivedAt ? ("ARCHIVED" as const) : row.scheduledAt ? ("SCHEDULED" as const) : row.publishedVersionId ? ("PUBLISHED" as const) : ("DRAFT" as const),
    hasNewerDraft: row.publishedVersionId !== null && row.publishedVersionId !== latest.id,
    publishedAt: row.publishedVersionId ? (row.publishedAt?.toISOString() ?? null) : null,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    updatedAt: latest.createdAt.toISOString(),
  };
}

export function pageRoutes({ db, keys, config }: Services): RouteDefinition[] {
  const read = { kind: "staff", permission: "cms:read" } as const;
  const update = { kind: "staff", permission: "cms:update" } as const;
  const publish = { kind: "staff", permission: "cms:approve" } as const;

  const load = async (tx: Transaction, id: string) => found(await tx.page.findUnique({ where: { publicId: id }, include }), "page");
  const detail = async (tx: Transaction, id: string) => {
    const row = await load(tx, id);
    const latest = row.versions[0]!;
    return {
      ...show(row),
      latest: { ...latest, cover: latest.cover && showImage(latest.cover), blocks: await resolveBlocks(tx, latest.blocks) },
      publishedNumber: row.publishedVersion?.number ?? null,
      scheduledNumber: row.scheduledVersion?.number ?? null,
      versions: row.versions.map(({ number, title, staff, createdAt }) => ({ number, title, by: staff?.name ?? null, createdAt: createdAt.toISOString() })),
    };
  };

  /** Locks the page, makes one change and records it. */
  const change = (context: { staff: StaffPrincipal; meta: RequestMeta; id: string; action: string }, work: (tx: Transaction, page: Row) => Promise<Record<string, unknown> | void>) =>
    busyTransaction(db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM pages WHERE public_id = ${context.id} FOR UPDATE`;
      const page = await load(tx, context.id);
      if (page.archivedAt && context.action !== "page.restored") throw new AppError("CONFLICT", "This page is archived.");
      const changes = await work(tx, page);
      await writeAudit(tx, context.meta, { actor: staffActor(context.staff), action: context.action, entity: { type: "page", id: context.id }, ...(changes && { changes }) });
      return detail(tx, context.id);
    });

  const findVersion = async (tx: Transaction, page: Row, number: number) => found(await tx.pageVersion.findUnique({ where: { pageId_number: { pageId: page.id, number } } }), "version");
  const assertPublishable = (version: { blocks: unknown }) => {
    if (!Array.isArray(version.blocks) || !version.blocks.length) throw new AppError("CONFLICT", "This page is empty. Add some content first.");
  };
  const cover = async (tx: Transaction, id: string | null) => {
    if (!id) return null;
    const asset = await tx.mediaAsset.findUnique({ where: { publicId: id } });
    if (!asset) throw fieldError("coverId", "Choose an image from the library.");
    return asset.id;
  };

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/pages",
      summary: "List pages, policies and articles",
      access: read,
      query: z.object({ ...pageQuery, kind: z.enum(PageKind).optional(), archived: z.enum(["true", "false"]).default("false") }),
      responses: { 200: { description: "Pages, latest change first", schema: listOf(summaryView) } },
      async handler({ query }) {
        const { q, page, pageSize, kind, archived } = query;
        const where: Prisma.PageWhereInput = {
          archivedAt: archived === "true" ? { not: null } : null,
          ...(kind && { kind }),
          ...(q && { OR: [{ slug: { contains: q } }, { versions: { some: { title: { contains: q } } } }] }),
        };
        const [rows, total] = await Promise.all([
          db.page.findMany({ where, include: { versions: { orderBy: { number: "desc" }, take: 1 } }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], ...pageOf(query) }),
          db.page.count({ where }),
        ]);
        return { data: rows.map(show), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages",
      summary: "Start a draft page or article",
      access: { kind: "staff", permission: "cms:create" },
      body: z.object({ kind: z.enum(["PAGE", "POLICY", "ARTICLE"]), title: text(200), slug }),
      responses: { 201: { description: "The draft", schema: detailView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("slug", "Another page has this address.", db.$transaction(async (tx) => {
          assertFree(body.kind, body.slug);
          const page = await tx.page.create({ data: { kind: body.kind, slug: body.slug, versions: { create: { number: 1, title: body.title, blocks: [], staffId: staff.id } } } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "page.created", entity: { type: "page", id: page.publicId }, changes: { kind: body.kind, slug: body.slug } });
          return detail(tx, page.publicId);
        })),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/pages/{id}",
      summary: "One page with its latest version and history",
      access: read,
      params: idParams,
      responses: { 200: { description: "The page", schema: detailView } },
      handler: ({ params }) => detail(db, params.id),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/pages/{id}",
      summary: "Save a new version. Visitors see no change until it is published.",
      access: update,
      params: idParams,
      body: contentInput.extend({ /** The version that was edited. */ basedOn: versionNumber }),
      responses: { 200: { description: "Saved as a draft", schema: detailView } },
      handler: ({ staff, params: { id }, body: { basedOn, coverId, ...body }, meta }) =>
        change({ staff, meta, id, action: "page.saved" }, async (tx, page) => {
          const latest = page.versions[0]!.number;
          if (basedOn !== latest) throw new AppError("CONFLICT", STALE);
          await assertBlockReferences(tx, body.blocks);
          await tx.pageVersion.create({ data: { ...body, coverId: await cover(tx, coverId), pageId: page.id, number: latest + 1, staffId: staff.id } });
          await tx.page.update({ where: { id: page.id }, data: { updatedAt: new Date() } });
          return { version: latest + 1 };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages/{id}/restore-version",
      summary: "Copy an earlier version into a new draft",
      access: update,
      params: idParams,
      body: z.object({ number: versionNumber }),
      responses: { 200: { description: "Saved as a draft", schema: detailView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        change({ staff, meta, id, action: "page.version_restored" }, async (tx, page) => {
          const { title, excerpt, seoTitle, seoDescription, coverId, blocks } = await findVersion(tx, page, body.number);
          const number = page.versions[0]!.number + 1;
          await tx.pageVersion.create({ data: { title, excerpt, seoTitle, seoDescription, coverId, blocks: blocks as Prisma.InputJsonArray, pageId: page.id, number, staffId: staff.id } });
          await tx.page.update({ where: { id: page.id }, data: { updatedAt: new Date() } });
          return { from: body.number, version: number };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages/{id}/publish",
      summary: "Show a version to visitors now",
      access: publish,
      params: idParams,
      body: z.object({ number: versionNumber }),
      responses: { 200: { description: "Published", schema: detailView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        change({ staff, meta, id, action: "page.published" }, async (tx, page) => {
          const version = await findVersion(tx, page, body.number);
          assertPublishable(version);
          await tx.page.update({
            where: { id: page.id },
            data: { publishedVersionId: version.id, publishedAt: page.publishedVersionId ? page.publishedAt : new Date(), scheduledVersionId: null, scheduledAt: null },
          });
          return { version: { from: page.publishedVersion?.number ?? null, to: body.number } };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages/{id}/unpublish",
      summary: "Hide a page from visitors",
      access: publish,
      params: idParams,
      responses: { 200: { description: "Hidden", schema: detailView } },
      handler: ({ staff, params: { id }, meta }) =>
        change({ staff, meta, id, action: "page.unpublished" }, async (tx, page) => {
          if (!page.publishedVersionId) throw new AppError("CONFLICT", "This page is not published.");
          await tx.page.update({ where: { id: page.id }, data: { publishedVersionId: null } });
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages/{id}/schedule",
      summary: "Publish a version at a set time, or cancel that",
      access: publish,
      params: idParams,
      body: z.object({ number: versionNumber, at: dateTime.nullable() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        change({ staff, meta, id, action: body.at ? "page.scheduled" : "page.schedule_cancelled" }, async (tx, page) => {
          if (!body.at) {
            await tx.page.update({ where: { id: page.id }, data: { scheduledVersionId: null, scheduledAt: null } });
            return;
          }
          const at = new Date(body.at);
          if (at <= new Date()) throw fieldError("at", "Choose a time in the future.");
          const version = await findVersion(tx, page, body.number);
          assertPublishable(version);
          await tx.page.update({ where: { id: page.id }, data: { scheduledVersionId: version.id, scheduledAt: at } });
          return { version: body.number, at: body.at };
        }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/pages/{id}/slug",
      summary: "Change a page's address. Visitors to the old address are sent to the new one.",
      access: publish,
      params: idParams,
      body: z.object({ slug }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params: { id }, body, meta }) =>
        uniqueField("slug", "Another page has this address.", change({ staff, meta, id, action: "page.address_changed" }, async (tx, page) => {
          if (FIXED.has(page.slug)) throw new AppError("CONFLICT", "This page has a fixed address, because other parts of the website depend on it.");
          if (page.slug === body.slug) return;
          assertFree(page.kind, body.slug);
          await tx.page.update({ where: { id: page.id }, data: { slug: body.slug } });
          const [fromPath, toPath] = [pagePath(page), pagePath({ kind: page.kind, slug: body.slug })];
          await tx.redirect.deleteMany({ where: { fromPath: toPath } });
          await tx.redirect.updateMany({ where: { toPath: fromPath }, data: { toPath } });
          if (page.publishedAt) await tx.redirect.upsert({ where: { fromPath }, create: { fromPath, toPath }, update: { toPath } });
          return { slug: { from: page.slug, to: body.slug } };
        })),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/pages/{id}/archived",
      summary: "Put a page away, or bring it back",
      access: { kind: "staff", permission: "cms:delete" },
      params: idParams,
      body: z.object({ archived: z.boolean() }),
      responses: { 200: { description: "Saved", schema: detailView } },
      handler: ({ staff, params: { id }, body: { archived }, meta }) =>
        change({ staff, meta, id, action: archived ? "page.archived" : "page.restored" }, async (tx, page) => {
          if (archived && (page.kind === "HOME" || page.kind === "POLICY")) throw new AppError("CONFLICT", "The home page and policies cannot be archived.");
          if (archived && (page.publishedVersionId || page.scheduledAt)) throw new AppError("CONFLICT", "Unpublish this page and cancel its schedule first.");
          await tx.page.update({ where: { id: page.id }, data: { archivedAt: archived ? new Date() : null } });
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/pages/{id}/preview-link",
      summary: "A one-hour link that shows a version on the website",
      access: read,
      params: idParams,
      body: z.object({ number: versionNumber }),
      responses: { 200: { description: "The link. Anyone who has it can see this version until it expires.", schema: z.object({ url: z.string(), expiresAt: dateTime }).openapi("PreviewLink") } },
      async handler({ params: { id }, body }) {
        await findVersion(db, await load(db, id), body.number);
        const expires = Date.now() + PREVIEW_MS;
        const query = new URLSearchParams({ page: id, version: String(body.number), expires: String(expires), signature: keys.sign("page-preview", `${id}:${body.number}:${expires}`) });
        return { url: `${config.storefrontOrigin}/preview?${query}`, expiresAt: new Date(expires).toISOString() };
      },
    }),
  ];
}
