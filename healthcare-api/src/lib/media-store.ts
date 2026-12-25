import { createLocalDocumentStore } from "./document-store.js";

/** Public images. The Cloudinary adapter arrives with the account; this one is the test adapter. */
export type MediaStore = {
  /** Saves an image and returns the address browsers load it from. */
  put(key: string, data: Buffer, mimeType: string): Promise<string>;
  get(key: string): Promise<Buffer>;
};

export function createLocalMediaStore(folder: string, address: string): MediaStore {
  const files = createLocalDocumentStore(folder);
  return {
    async put(key, data) {
      await files.put(key, data);
      return `${address}/${key}`;
    },
    get: files.get,
  };
}
