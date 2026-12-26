import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Private files. The S3 adapter arrives with hosting; this one is the test adapter. */
export type DocumentStore = {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
};

export function createLocalDocumentStore(folder: string): DocumentStore {
  const path = (key: string) => {
    if (!/^[\w-]+$/.test(key)) throw new Error("Invalid storage key");
    return join(folder, key);
  };
  return {
    async put(key, data) {
      await mkdir(folder, { recursive: true });
      await writeFile(path(key), data, { flag: "wx" });
    },
    get: (key) => readFile(path(key)),
    delete: (key) => rm(path(key), { force: true }),
  };
}

const SIGNATURES: { mimeType: string; bytes: number[] }[] = [
  { mimeType: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mimeType: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mimeType: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];

/** Reads the type from the content. The name and type sent by a browser are not trusted. */
export const detectDocumentType = (data: Buffer): string | null =>
  SIGNATURES.find(({ bytes }) => bytes.every((byte, index) => data[index] === byte))?.mimeType ?? null;
