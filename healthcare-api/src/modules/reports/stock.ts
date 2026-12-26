import { Prisma, type BatchStatus, type MovementType } from "../../generated/prisma/client.js";
import { addDays, daysBetween, indiaDate, toDay } from "../../lib/dates.js";
import type { Transaction } from "../../lib/services.js";
import { readSetting } from "../settings/settings.js";
import { chartTitle, groupRows, money, number, pointsOf, sumOf, text, type Builder, type Table } from "./builder.js";
import { fillPoints, groupedBy, indiaTime, readPeriod, type Period } from "./report.js";

const TYPES: Record<MovementType, string> = { RECEIPT: "Received", SALE: "Sent to buyers", RETURN: "Put back after a return or failed delivery", ADJUSTMENT: "Corrected by staff", DAMAGE: "Damaged" };
type Product = { variant: bigint; name: string; size: string; sku: string };
const product = Prisma.sql`v.id AS variant, p.name, v.name AS size, v.sku`;

export const stockReport: Builder = async (db, _staff, period) => {
  const inPeriod = Prisma.sql`m.created_at >= ${period.start} AND m.created_at < ${period.end}`;
  const [moves, changes, levels] = await Promise.all([
    db.$queryRaw<{ label: string; type: MovementType; count: unknown; units: unknown }[]>`
      SELECT ${groupedBy(period, indiaTime(Prisma.sql`m.created_at`))} AS label, m.type, COUNT(*) AS count, SUM(m.quantity) AS units
      FROM stock_movements m WHERE ${inPeriod} GROUP BY label, m.type`,
    db.$queryRaw<{ variant: bigint; type: MovementType; units: unknown }[]>`
      SELECT b.variant_id AS variant, m.type, SUM(m.quantity) AS units
      FROM stock_movements m JOIN stock_levels l ON l.id = m.level_id JOIN batches b ON b.id = l.batch_id
      WHERE ${inPeriod} GROUP BY b.variant_id, m.type`,
    // Every product that ever had a batch, so one that sold out in the period is there too.
    db.$queryRaw<(Product & { onHand: unknown; held: unknown; value: unknown })[]>`
      SELECT ${product}, SUM(l.on_hand) AS onHand, SUM(l.reserved) AS held, SUM(l.on_hand * b.mrp_paise) AS value
      FROM stock_levels l JOIN batches b ON b.id = l.batch_id JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id
      GROUP BY v.id, p.name, v.name, v.sku ORDER BY p.name, v.id`,
  ]);
  const byVariant = groupRows(changes, ({ variant }) => String(variant));
  const units = (rows: { type: MovementType; units: unknown }[], ...types: MovementType[]) => sumOf(rows.filter(({ type }) => types.includes(type)), (row) => row.units);
  const sent = moves.filter(({ type }) => type === "SALE").map((row) => ({ ...row, units: 0 - Number(row.units) }));

  return {
    title: "Stock",
    explanation: "Units that came in and went out in this period. The columns and figures with \"now\" show this moment, whatever period you choose. Units held now are part of the units on hand and promised to an order. Stock is the same for everyone, so this report does not depend on your team.",
    figures: [
      { label: "Received", value: units(moves, "RECEIPT"), unit: "number" },
      { label: "Sent to buyers", value: sumOf(sent, (row) => row.units), unit: "number" },
      { label: "Put back", value: units(moves, "RETURN"), unit: "number" },
      { label: "Other changes", value: units(moves, "ADJUSTMENT", "DAMAGE"), unit: "number" },
      { label: "On hand now", value: sumOf(levels, ({ onHand }) => onHand), unit: "number" },
      { label: "Value at MRP now", value: sumOf(levels, ({ value }) => value), unit: "money" },
    ],
    chart: { title: chartTitle("Units sent to buyers", period), unit: "number", points: fillPoints(period, pointsOf(sent, (row) => row.units)) },
    tables: [
      {
        title: "By type of change",
        columns: [text("Change"), number("Entries"), number("Units")],
        rows: (Object.keys(TYPES) as MovementType[]).map((type) => [TYPES[type], sumOf(moves.filter((row) => row.type === type), ({ count }) => count), units(moves, type)]),
      },
      {
        title: "By product",
        columns: [text("Product"), text("SKU"), number("Received"), number("Sent"), number("Put back"), number("Other changes"), number("On hand now"), number("Held now"), money("Value at MRP now")],
        rows: levels.flatMap(({ variant, name, size, sku, onHand, held, value }) => {
          const own = byVariant.get(String(variant)) ?? [];
          if (!own.length && !Number(onHand)) return [];
          return [[`${name}, ${size}`, sku, units(own, "RECEIPT"), 0 - units(own, "SALE"), units(own, "RETURN"), units(own, "ADJUSTMENT", "DAMAGE"), Number(onHand), Number(held), Number(value)]];
        }),
      },
    ],
  };
};

/** Without dates: from today, for as many days as the stock settings call near. */
export async function nearExpiryPeriod(db: Transaction, query: { from?: Date | undefined; to?: Date | undefined }): Promise<Period> {
  const from = query.from ?? indiaDate();
  const { nearExpiryDays } = await readSetting(db, "stock");
  // A report covers one year at most.
  return readPeriod({ from, to: query.to ?? addDays(from, Math.min(nearExpiryDays, 365)) });
}

type BatchRow = Omit<Product, "variant"> & { batch: string; expires: string; label: string; sellUntil: string; status: BatchStatus; units: unknown; value: unknown };
const STATUS: Record<BatchStatus, string> = { ACTIVE: "", BLOCKED: "Blocked", RECALLED: "Recalled" };

export const nearExpiryReport: Builder = async (db, _staff, period) => {
  const today = indiaDate();
  const isoDay = (column: Prisma.Sql) => Prisma.sql`DATE_FORMAT(${column}, '%Y-%m-%d')`;
  const batches = (which: Prisma.Sql) => db.$queryRaw<BatchRow[]>`
    SELECT p.name, v.name AS size, v.sku, b.batch_number AS batch, ${isoDay(Prisma.sql`b.expires_on`)} AS expires, ${groupedBy(period, Prisma.sql`b.expires_on`)} AS label,
      ${isoDay(Prisma.sql`b.sell_until`)} AS sellUntil, b.status, SUM(l.on_hand) AS units, SUM(l.on_hand * b.mrp_paise) AS value
    FROM batches b JOIN stock_levels l ON l.batch_id = b.id JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id
    WHERE l.on_hand > 0 AND ${which} GROUP BY b.id, p.name, v.name, v.sku ORDER BY b.expires_on, b.id`;
  const [near, expired] = await Promise.all([
    batches(Prisma.sql`b.expires_on BETWEEN ${toDay(period.from)} AND ${toDay(period.to)} AND b.expires_on >= ${toDay(today)}`),
    batches(Prisma.sql`b.expires_on < ${toDay(today)}`),
  ]);
  const table = (title: string, rows: BatchRow[]): Table => ({
    title,
    columns: [text("Product"), text("SKU"), text("Batch"), text("Expires on"), number("Days left"), text("Last day of sale"), number("Units"), money("Value at MRP"), text("Note")],
    rows: rows.map(({ name, size, sku, batch, expires, sellUntil, status, units, value }) => [`${name}, ${size}`, sku, batch, expires, daysBetween(today, new Date(expires)), sellUntil, Number(units), Number(value), STATUS[status] || null]),
  });
  const units = (rows: BatchRow[]) => sumOf(rows, (row) => row.units);
  const value = (rows: BatchRow[]) => sumOf(rows, (row) => row.value);

  return {
    title: "Near expiry",
    explanation: "Batches that still have units and expire in this period. Units are what is on hand now. After the last day of sale, the store no longer offers a batch. Batches that have already expired are in their own table, whatever period you choose.",
    figures: [
      { label: "Batches near expiry", value: near.length, unit: "number" },
      { label: "Units near expiry", value: units(near), unit: "number" },
      { label: "Value at MRP", value: value(near), unit: "money" },
      { label: "Expired batches with units", value: expired.length, unit: "number" },
      { label: "Expired units", value: units(expired), unit: "number" },
      { label: "Expired value at MRP", value: value(expired), unit: "money" },
    ],
    chart: { title: chartTitle("Units that expire", period), unit: "number", points: fillPoints(period, pointsOf(near, (row) => row.units)) },
    tables: [table("Batches near expiry", near), table("Expired batches", expired)],
  };
};
