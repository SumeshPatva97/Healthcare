import type { Response } from "express";
import { dateTime } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { Reply } from "../../http/routes.js";
import { safeEqual } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";

const LIFETIME_MS = 60_000;

export const documentLinkView = z.object({ path: z.string(), expiresAt: dateTime }).openapi("DocumentLink");
export const documentLinkQuery = z.object({ expires: z.coerce.number().int(), signature: z.string().length(64) });

type Person = { publicId: string };
type StoredDocument = { publicId: string; storageKey: string; mimeType: string; fileName: string };

/** One-minute links to private files. Each works only for the person it was made for. */
export function createDocumentLinks({ keys, documents }: Pick<Services, "keys" | "documents">) {
  const signature = (person: Person, documentId: string, expires: number) => keys.sign("document-link", `${person.publicId}:${documentId}:${expires}`);
  return {
    create(person: Person, documentId: string, path: string) {
      const expires = Date.now() + LIFETIME_MS;
      const query = new URLSearchParams({ expires: String(expires), signature: signature(person, documentId, expires) });
      return { path: `${path}?${query}`, expiresAt: new Date(expires).toISOString() };
    },
    async open(person: Person, document: StoredDocument, link: z.output<typeof documentLinkQuery>, res: Response) {
      if (link.expires < Date.now() || !safeEqual(link.signature, signature(person, document.publicId, link.expires))) {
        throw new AppError("FORBIDDEN", "This link has expired. Open the document again.");
      }
      const file = await documents.get(document.storageKey);
      res.setHeader("Content-Type", document.mimeType);
      // Always a download, so an uploaded file never runs as a page on our address.
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`);
      return new Reply(200, file);
    },
  };
}
