import { dateTime, day, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import type { Database, Transaction } from "../../lib/services.js";
import { priceLines } from "../cart/pricing.js";
import type { PostalAddress } from "../customers/address.js";

export const quoteStatus = z.enum(["REQUESTED", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"]);

/** What buyers and staff both see. */
export const quoteSummary = {
  id: publicId,
  number: z.string(),
  status: quoteStatus,
  createdAt: dateTime,
  /** The last day on which it can be accepted. */
  validUntil: day.nullable(),
  productCount: z.number(),
};
export const quoteTotals = z
  .object({ subtotalPaise: z.number(), shippingPaise: z.number(), taxPaise: z.number(), totalPaise: z.number() })
  .openapi("QuoteTotals");
export const quoteOrder = z.object({ id: publicId, number: z.string() });

export const quoteInclude = {
  organisation: true,
  customer: { select: { name: true, email: true } },
  assignedStaff: { select: { publicId: true, name: true } },
  items: { include: { variant: { include: { product: true } } }, orderBy: { id: "asc" } },
  order: true,
} satisfies Prisma.QuoteInclude;
export type FullQuote = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }>;

export const isPast = ({ validUntil }: { validUntil: Date | null }) => validUntil !== null && validUntil < indiaDate();
/** The job that saves EXPIRED runs a little after midnight, so the date decides. */
export const statusOf = (quote: Pick<FullQuote, "status" | "validUntil">) => (quote.status === "SENT" && isPast(quote) ? "EXPIRED" : quote.status);

export const addressOf = (quote: { address: Prisma.JsonValue }) => quote.address as PostalAddress;
export const orderOf = ({ order }: FullQuote) => order && { id: order.publicId, number: order.number };

export const showSummary = (quote: Pick<FullQuote, "publicId" | "number" | "status" | "createdAt" | "validUntil"> & { items: unknown[] }) => ({
  id: quote.publicId,
  number: quote.number,
  status: statusOf(quote),
  createdAt: quote.createdAt.toISOString(),
  validUntil: quote.validUntil && toDay(quote.validUntil),
  productCount: quote.items.length,
});

export const agreedPrices = ({ items, shippingPaise }: FullQuote) => ({ prices: new Map(items.map((item) => [item.variantId, item.unitPricePaise])), shippingPaise: shippingPaise ?? 0 });

/** Adds up a quote in the same way as the order it becomes. */
export const priceQuote = (tx: Transaction, quote: FullQuote) =>
  priceLines(tx, { buyer: { business: { id: quote.organisationId } }, lines: quote.items, agreed: agreedPrices(quote) });

/** Waits for anyone else who is changing this quote. Call it first. */
export const lockQuote = (tx: Transaction, id: string) => tx.$queryRaw`SELECT id FROM quotes WHERE public_id = ${id} FOR UPDATE`;

export async function expireQuotes(db: Database): Promise<number> {
  const { count } = await db.quote.updateMany({ where: { status: "SENT", validUntil: { lt: indiaDate() } }, data: { status: "EXPIRED" } });
  return count;
}
