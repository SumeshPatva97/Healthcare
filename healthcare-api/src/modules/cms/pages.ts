import { dateTime, orNull, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { PageKind, PageVersion, Prisma } from "../../generated/prisma/client.js";
import type { Database, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { writeAudit } from "../audit/audit.js";
import { imageView, showImage } from "../media/routes.js";
import { blockView, resolveBlocks } from "./blocks.js";

/** Where each kind of page lives on the website. */
export const pagePath = ({ kind, slug }: { kind: PageKind; slug: string }) =>
  ({ HOME: "/", PAGE: `/${slug}`, POLICY: `/policies/${slug}`, ARTICLE: `/articles/${slug}` })[kind];

export const contentView = z
  .object({
    kind: z.enum(["HOME", "PAGE", "POLICY", "ARTICLE"]),
    slug: z.string(),
    path: z.string(),
    title: z.string(),
    excerpt: z.string().nullable(),
    seoTitle: z.string().nullable(),
    seoDescription: z.string().nullable(),
    cover: orNull(imageView),
    blocks: z.array(blockView),
    publishedAt: dateTime.nullable(),
  })
  .openapi("PageContent");

export async function showContent(tx: Transaction, page: { kind: PageKind; slug: string; publishedAt: Date | null }, version: PageVersion & { cover: Prisma.MediaAssetGetPayload<object> | null }) {
  return {
    ...version,
    kind: page.kind,
    slug: page.slug,
    path: pagePath(page),
    cover: version.cover && showImage(version.cover),
    blocks: await resolveBlocks(tx, version.blocks),
    publishedAt: page.publishedAt?.toISOString() ?? null,
  };
}

/** Publishes every page whose time has come. Runs in the worker, so nobody has to be online. */
export async function publishScheduledPages(db: Database, now = new Date()): Promise<number> {
  const due = await db.page.findMany({ where: { scheduledAt: { lte: now } }, select: { id: true }, orderBy: { scheduledAt: "asc" } });
  let published = 0;
  for (const { id } of due) {
    published += await busyTransaction(db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM pages WHERE id = ${id} FOR UPDATE`;
      const page = await tx.page.findUniqueOrThrow({ where: { id }, include: { scheduledVersion: true } });
      // Someone may have cancelled or moved it in the meantime.
      if (!page.scheduledVersion || !page.scheduledAt || page.scheduledAt > now) return 0;
      await tx.page.update({ where: { id }, data: { publishedVersionId: page.scheduledVersion.id, publishedAt: page.publishedAt ?? now, scheduledVersionId: null, scheduledAt: null } });
      await writeAudit(tx, null, { actor: { type: "SYSTEM" }, action: "page.published", entity: { type: "page", id: page.publicId }, changes: { version: page.scheduledVersion.number, scheduled: true } });
      return 1;
    });
  }
  return published;
}

export const previewQuery = z.object({ page: publicId, version: z.coerce.number().int().min(1), expires: z.coerce.number().int(), signature: z.string().length(64) });
