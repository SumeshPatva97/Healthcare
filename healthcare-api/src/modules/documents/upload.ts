import { randomUUID } from "node:crypto";
import { sha256 } from "../../lib/crypto.js";
import { detectDocumentType } from "../../lib/document-store.js";
import type { Services } from "../../lib/services.js";
import { fieldError } from "../customers/helpers.js";

/** Keeps letters in any language, and removes anything that could act as a path or a header. */
export const cleanFileName = (name: string) => name.replaceAll(/[^\p{L}\p{M}\p{N} ._()-]/gu, "_");

export function requireFile(data: unknown): Buffer {
  if (!Buffer.isBuffer(data) || data.length === 0) throw fieldError("file", "Choose a file.");
  return data;
}

export function checkDocument(body: unknown, fileName: string) {
  const data = requireFile(body);
  const mimeType = detectDocumentType(data);
  if (!mimeType) throw fieldError("file", "Use a PDF, JPEG or PNG file.");
  return { data, mimeType, fileName: cleanFileName(fileName) };
}

/** Saves a private file and returns the details its record needs. */
export async function storeDocument({ documents }: Pick<Services, "documents">, { data, mimeType, fileName }: ReturnType<typeof checkDocument>) {
  const storageKey = randomUUID();
  await documents.put(storageKey, data);
  return { fileName, mimeType, sizeBytes: data.length, sha256: sha256(data), storageKey };
}
