import { z } from "../../http/openapi.js";
import type { Shopper } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { randomToken, safeEqual, type Keys } from "../../lib/crypto.js";
import type { CustomerPrincipal } from "../customers/principal.js";

/** The secret in a guest's link to an order or complaint. It is worked out from the ID, so it is not saved anywhere. */
export const accessKey = (keys: Keys, kind: "order" | "grievance", publicId: string) => keys.sign(`${kind}-link`, publicId).slice(0, 43);

/** Sent with every request about a guest's own order. A logged-in customer does not need it. */
export const keyQuery = z.object({ key: z.string().max(100).optional() });

/** Orders of a customer: their own, and those of the business they buy for. Who has left a business no longer sees what they ordered for it. */
export const ordersOf = ({ id, business }: Pick<CustomerPrincipal, "id" | "business">): Prisma.OrderWhereInput[] => [
  { customerId: id, organisationId: null },
  { customerId: id, organisation: { members: { some: { customerId: id, status: "ACTIVE" } } } },
  ...(business ? [{ organisationId: business.id }] : []),
];

/**
 * Limits a query to orders this person may open: their own, and those of the business they buy for.
 * A guest's order needs the key from its link. Returns a condition that matches nothing when there is no right to see it.
 */
export function heldBy(keys: Keys, { customer }: Shopper, publicId: string, key: string | undefined): Prisma.OrderWhereInput {
  const ways = customer ? ordersOf(customer) : [];
  if (key && safeEqual(key, accessKey(keys, "order", publicId))) ways.push({ customerId: null });
  return { publicId, OR: ways.length ? ways : [{ id: 0n }] };
}

const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
/** A number to say on the phone, such as HE-7K3M-9QXD. Random, so it does not reveal how much is sold. */
export function documentNumber(prefix: string): string {
  const bytes = Buffer.from(randomToken(), "base64url");
  const text = [...bytes.subarray(0, 8)].map((byte) => LETTERS[byte % LETTERS.length]).join("");
  return `${prefix}-${text.slice(0, 4)}-${text.slice(4)}`;
}
