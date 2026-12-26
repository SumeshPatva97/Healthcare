import "server-only";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { shared } from "./catalogue-public";

const FOLDER = join(process.cwd(), "public", "models", "products");
const known = new Map<string, () => Promise<string | null>>();

/**
 * The 3D model of a product: the file public/models/products/<slug>.glb, made from the real product.
 * Without one the page shows photos only. A general model never takes its place.
 */
export function findModel(slug: string): Promise<string | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return Promise.resolve(null);
  let look = known.get(slug);
  if (!look) {
    // The date in the address lets browsers keep the file until it is replaced.
    look = shared(() => stat(join(/* turbopackIgnore: true */ FOLDER, `${slug}.glb`)).then(({ mtimeMs }) => `/models/products/${slug}.glb?v=${Math.round(mtimeMs)}`, () => null));
    known.set(slug, look);
  }
  return look();
}
