import type { Transaction } from "../../lib/services.js";

export type Rating = { average: number; count: number };

/** The average of approved reviews, to one decimal. Products without reviews are left out. */
export async function loadRatings(tx: Transaction, productIds: bigint[]): Promise<Map<bigint, Rating>> {
  if (!productIds.length) return new Map();
  const rows = await tx.productReview.groupBy({ by: ["productId"], where: { productId: { in: productIds }, status: "APPROVED" }, _avg: { rating: true }, _count: true });
  return new Map(rows.map((row) => [row.productId, { average: Math.round((row._avg.rating ?? 0) * 10) / 10, count: row._count }]));
}
