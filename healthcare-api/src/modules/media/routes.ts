import { randomUUID } from "node:crypto";
import { imageSize } from "image-size";
import { dateTime, idParams, listOf, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, Reply, type RouteDefinition } from "../../http/routes.js";
import type { MediaAsset, Prisma } from "../../generated/prisma/client.js";
import type { Services } from "../../lib/services.js";
import { found, staffActor } from "../access/actor.js";
import { writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { cleanFileName, requireFile } from "../documents/upload.js";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX_SIDE = 8000;

const assetView = z
  .object({ id: publicId, url: z.string(), fileName: z.string(), alt: z.string(), width: z.number(), height: z.number(), sizeBytes: z.number(), archived: z.boolean(), createdAt: dateTime })
  .openapi("MediaAsset");
const show = (row: MediaAsset) => ({ ...row, id: row.publicId, archived: row.archivedAt !== null, createdAt: row.createdAt.toISOString() });

/** What pages and products need to show an image. */
export const imageView = z.object({ id: publicId, url: z.string(), alt: z.string(), width: z.number(), height: z.number() }).openapi("Image");
export const showImage = ({ publicId: id, url, alt, width, height }: Pick<MediaAsset, "publicId" | "url" | "alt" | "width" | "height">) => ({ id, url, alt, width, height });

/** Reads type and size from the content, not from the name or the browser. */
export function inspectImage(data: Buffer) {
  let size: ReturnType<typeof imageSize>;
  try {
    size = imageSize(data);
  } catch {
    throw fieldError("file", "Use a JPEG, PNG or WebP image.");
  }
  const mimeType = TYPES[size.type ?? ""];
  if (!mimeType) throw fieldError("file", "Use a JPEG, PNG or WebP image.");
  if (!size.width || !size.height || size.width > MAX_SIDE || size.height > MAX_SIDE) throw fieldError("file", `Use an image of at most ${MAX_SIDE} pixels on each side.`);
  return { mimeType, width: size.width, height: size.height };
}

/** Checks and saves an uploaded image. The caller creates the record from the returned details. */
export async function storeImage({ media }: Pick<Services, "media">, body: unknown, { fileName, alt }: { fileName: string; alt: string }) {
  const data = requireFile(body);
  const details = inspectImage(data);
  const storageKey = randomUUID();
  const url = await media.put(storageKey, data, details.mimeType);
  return { ...details, storageKey, url, fileName: cleanFileName(fileName), alt, sizeBytes: data.length };
}

export function mediaRoutes(services: Services): RouteDefinition[] {
  const { db, media } = services;
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/media",
      summary: "The media library",
      access: { kind: "staff", permission: "cms:read" },
      query: z.object({ ...pageQuery, archived: z.enum(["true", "false"]).default("false") }),
      responses: { 200: { description: "Images, latest first", schema: listOf(assetView) } },
      async handler({ query }) {
        const { q, page, pageSize, archived } = query;
        const where: Prisma.MediaAssetWhereInput = {
          archivedAt: archived === "true" ? { not: null } : null,
          ...(q && { OR: [{ fileName: { contains: q } }, { alt: { contains: q } }] }),
        };
        const [rows, total] = await Promise.all([db.mediaAsset.findMany({ where, orderBy: { id: "desc" }, ...pageOf(query) }), db.mediaAsset.count({ where })]);
        return { data: rows.map(show), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/media/uploads",
      summary: "Add a JPEG, PNG or WebP image, up to 5 MB",
      access: { kind: "staff", permission: "cms:create" },
      rawBodyLimit: "5mb",
      query: z.object({ fileName: text(150), alt: text(300) }),
      responses: { 201: { description: "The saved image", schema: assetView } },
      async handler({ staff, query, req, meta }) {
        const data = await storeImage(services, req.body, query);
        return db.$transaction(async (tx) => {
          const row = await tx.mediaAsset.create({ data });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "media.added", entity: { type: "media", id: row.publicId }, changes: { alt: row.alt } });
          return show(row);
        });
      },
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/media/{id}",
      summary: "Change an image's description, or hide it from the library",
      access: { kind: "staff", permission: "cms:update" },
      params: idParams,
      body: z.object({ alt: text(300).optional(), archived: z.boolean().optional() }),
      responses: { 200: { description: "Saved. Pages that use the image keep it.", schema: assetView } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const before = found(await tx.mediaAsset.findUnique({ where: { publicId: params.id } }), "image");
          const row = await tx.mediaAsset.update({
            where: { id: before.id },
            data: { ...(body.alt && { alt: body.alt }), ...(body.archived !== undefined && { archivedAt: body.archived ? new Date() : null }) },
          });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "media.changed", entity: { type: "media", id: params.id }, changes: { ...body } });
          return show(row);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/media/{key}",
      summary: "An image saved by the local test adapter",
      access: { kind: "public" },
      params: z.object({ key: publicId }),
      responses: { 200: { description: "The image" } },
      async handler({ params, res }) {
        const row = found(await db.mediaAsset.findUnique({ where: { storageKey: params.key } }), "image");
        res.setHeader("Content-Type", row.mimeType);
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        // The websites run on other addresses and must be able to show it.
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        return new Reply(200, await media.get(row.storageKey));
      },
    }),
  ];
}
