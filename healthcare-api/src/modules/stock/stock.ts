import { Prisma, type MovementType } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Database, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";

/** The only way to change on-hand stock, so the quantity always matches its history. */
export async function recordMovement(
  tx: Transaction,
  movement: { levelId: bigint; type: MovementType; quantity: number; reason?: string | null; reference?: string | null; staffId: bigint | null },
): Promise<void> {
  const { levelId, quantity } = movement;
  // Reserved units are promised to a customer, so they cannot be taken away here.
  const changed = await tx.$executeRaw`UPDATE stock_levels SET on_hand = on_hand + ${quantity} WHERE id = ${levelId} AND CAST(on_hand AS SIGNED) + ${quantity} >= reserved`;
  if (changed !== 1) throw new AppError("CONFLICT", "There are not enough free units in this batch. Some may be reserved for customers.");
  await tx.stockMovement.create({ data: movement });
}

export type StockRequest = { variantId: bigint; quantity: number };

/**
 * Holds stock for a checkout, earliest expiry first. All of it or none of it.
 * Rows are locked, so two buyers can never hold the same unit. Run it inside busyTransaction.
 */
export async function reserveStock(tx: Transaction, { reference, items, expiresAt }: { reference: string; items: StockRequest[]; expiresAt: Date }) {
  const wanted = new Map<bigint, number>();
  for (const { variantId, quantity } of items) wanted.set(variantId, (wanted.get(variantId) ?? 0) + quantity);
  // Always the same order, so two checkouts with the same products do not wait for each other.
  const ordered = [...wanted].sort(([a], [b]) => (a < b ? -1 : 1));
  const today = toDay(indiaDate());

  for (const [variantId, quantity] of ordered) {
    const levels = await tx.$queryRaw<{ id: bigint; free: bigint | number }[]>`
      SELECT l.id, l.on_hand - l.reserved AS free
      FROM batches b JOIN stock_levels l ON l.batch_id = b.id
      WHERE b.variant_id = ${variantId} AND b.status = 'ACTIVE' AND b.sell_until >= ${today}
      ORDER BY b.expires_on, l.id FOR UPDATE`;
    let missing = quantity;
    for (const level of levels) {
      const take = Math.min(missing, Number(level.free));
      if (take <= 0) continue;
      await tx.stockLevel.update({ where: { id: level.id }, data: { reserved: { increment: take } } });
      await tx.stockReservation.create({ data: { reference, levelId: level.id, quantity: take, expiresAt } });
      missing -= take;
      if (missing === 0) break;
    }
    if (missing > 0) throw new AppError("CONFLICT", "There is not enough stock for one of the products. Lower the quantity and try again.");
  }
}

/** Gives held stock back. Safe to call twice: only reservations that are still active count. */
export async function releaseStock(tx: Transaction, reference: string, status: "RELEASED" | "EXPIRED"): Promise<number> {
  const onlyExpired = status === "EXPIRED" ? Prisma.sql`AND expires_at <= ${new Date()}` : Prisma.empty;
  const rows = await tx.$queryRaw<{ id: bigint; level_id: bigint; quantity: bigint | number }[]>`
    SELECT id, level_id, quantity FROM stock_reservations WHERE reference = ${reference} AND status = 'ACTIVE' ${onlyExpired} ORDER BY level_id FOR UPDATE`;
  for (const row of rows) {
    await tx.stockLevel.update({ where: { id: row.level_id }, data: { reserved: { decrement: Number(row.quantity) } } });
    await tx.stockReservation.update({ where: { id: row.id }, data: { status } });
  }
  return rows.length;
}

export async function releaseExpiredReservations(db: Database): Promise<number> {
  const due = await db.stockReservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: new Date() } },
    select: { reference: true },
    distinct: ["reference"],
    take: 500,
  });
  let released = 0;
  for (const { reference } of due) released += await busyTransaction(db, (tx) => releaseStock(tx, reference, "EXPIRED"));
  return released;
}

/** Compares every quantity with its history. An empty list means the stock is right. */
export async function findStockDifferences(db: Transaction) {
  const rows = await db.$queryRaw<{ batch: string; onHand: number; moved: unknown; reserved: number; held: unknown }[]>`
    SELECT b.public_id AS batch, l.on_hand AS onHand, l.reserved,
      COALESCE((SELECT SUM(m.quantity) FROM stock_movements m WHERE m.level_id = l.id), 0) AS moved,
      COALESCE((SELECT SUM(r.quantity) FROM stock_reservations r WHERE r.level_id = l.id AND r.status IN ('ACTIVE', 'CONFIRMED')), 0) AS held
    FROM stock_levels l JOIN batches b ON b.id = l.batch_id
    HAVING onHand <> moved OR reserved <> held`;
  return rows.map((row) => ({ batch: row.batch, onHand: Number(row.onHand), moved: Number(row.moved), reserved: Number(row.reserved), held: Number(row.held) }));
}

/** Units that can be sold now, by variant. Blocked, recalled, expired and nearly expired batches do not count. */
export async function sellableUnits(db: Transaction, variantIds: bigint[]): Promise<Map<bigint, number>> {
  if (!variantIds.length) return new Map();
  const rows = await db.$queryRaw<{ id: bigint; units: unknown }[]>`
    SELECT b.variant_id AS id, SUM(l.on_hand - l.reserved) AS units
    FROM batches b JOIN stock_levels l ON l.batch_id = b.id
    WHERE b.variant_id IN (${Prisma.join(variantIds)}) AND b.status = 'ACTIVE' AND b.sell_until >= ${toDay(indiaDate())}
    GROUP BY b.variant_id`;
  return new Map(rows.map(({ id, units }) => [BigInt(id), Number(units)]));
}
