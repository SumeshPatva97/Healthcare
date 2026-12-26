import type { Services } from "../../lib/services.js";

export const MAX_PHOTOS = 6;
const HOUR = 3_600_000;
/** An hour less than photos are kept, so a photo is never removed while its return is being sent. */
export const usablePhotosFrom = () => new Date(Date.now() - 23 * HOUR);

/** Removes photos that were added but never sent with a return. */
export async function removeUnusedPhotos({ db, documents }: Pick<Services, "db" | "documents">): Promise<number> {
  const rows = await db.returnPhoto.findMany({ where: { returnRequestId: null, createdAt: { lt: new Date(Date.now() - 24 * HOUR) } }, take: 500 });
  for (const { id, storageKey } of rows) {
    // The file goes first, so a failure leaves a record to try again with.
    await documents.delete(storageKey);
    await db.returnPhoto.deleteMany({ where: { id } });
  }
  return rows.length;
}
