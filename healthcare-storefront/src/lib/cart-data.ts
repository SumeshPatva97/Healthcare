import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { api, OWN_COOKIE } from "./api/server";
import type { Cart } from "./cart";

/** Asked once for each page view and never shared between visitors. */
export const loadCart = cache(async (): Promise<Cart> => {
  const { data, response } = await api.GET("/v1/store/cart");
  if (!data) throw new Error(`The API answered with status ${response.status}`);
  return data;
});

const LONGEST_WAIT_MS = 2000;

/** Units in the cart for the header, or null when that cannot be found out quickly. */
export async function countUnits(): Promise<number | null> {
  // A new visitor has no cart to ask about.
  if (!(await cookies()).getAll().some(({ name }) => OWN_COOKIE.test(name))) return null;
  const late = new Promise<null>((resolve) => setTimeout(resolve, LONGEST_WAIT_MS, null));
  return Promise.race([loadCart().then(({ count }) => count), late]).catch(() => null);
}
