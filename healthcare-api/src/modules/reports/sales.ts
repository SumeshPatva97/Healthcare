import { Prisma } from "../../generated/prisma/client.js";
import { toDay } from "../../lib/dates.js";
import type { Transaction } from "../../lib/services.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { chartTitle, divide, groupRows, money, number, percent, pointsOf, sumOf, text, type Builder } from "./builder.js";
import { fillPoints, groupedBy, scopeSql, type Period } from "./report.js";

const BEST_SELLERS = 50;
const INVOICES = { documents: Prisma.sql`invoices`, lines: Prisma.sql`invoice_lines`, parent: Prisma.sql`l.invoice_id`, sign: Prisma.sql`` };
const CREDIT_NOTES = { documents: Prisma.sql`credit_notes`, lines: Prisma.sql`credit_note_lines`, parent: Prisma.sql`l.credit_note_id`, sign: Prisma.sql`-` };

/** Documents of the period that this employee may see. */
const issued = (staff: StaffPrincipal, { from, to }: Period) =>
  Prisma.sql`d.issued_on BETWEEN ${toDay(from)} AND ${toDay(to)} AND ${scopeSql(staff, Prisma.sql`o.assigned_staff_id`)}`;

type Documents = { label: string; business: unknown; count: unknown; total: unknown; tax: unknown };

async function documentTotals(db: Transaction, staff: StaffPrincipal, period: Period) {
  const of = ({ documents }: typeof INVOICES) => db.$queryRaw<Documents[]>`
    SELECT ${groupedBy(period, Prisma.sql`d.issued_on`)} AS label, o.organisation_id IS NOT NULL AS business,
      COUNT(*) AS count, SUM(d.total_paise) AS total, SUM(d.cgst_paise + d.sgst_paise + d.igst_paise) AS tax
    FROM ${documents} d JOIN orders o ON o.id = d.order_id
    WHERE ${issued(staff, period)} GROUP BY label, business`;
  const [invoices, creditNotes] = await Promise.all([of(INVOICES), of(CREDIT_NOTES)]);
  return { invoices, creditNotes };
}

function addUp({ invoices, creditNotes }: { invoices: Documents[]; creditNotes: Documents[] }) {
  const [invoicedPaise, creditedPaise] = [sumOf(invoices, ({ total }) => total), sumOf(creditNotes, ({ total }) => total)];
  return { invoicedPaise, creditedPaise, netPaise: invoicedPaise - creditedPaise, invoices: sumOf(invoices, ({ count }) => count) };
}

const netPoints = (period: Period, { invoices, creditNotes }: { invoices: Documents[]; creditNotes: Documents[] }) =>
  fillPoints(period, pointsOf([...invoices, ...creditNotes.map((row) => ({ ...row, total: -Number(row.total) }))], ({ total }) => total));

/** Invoices minus credit notes issued in the period, GST included. A day can be negative. */
export async function netSales(db: Transaction, staff: StaffPrincipal, period: Period): Promise<{ invoicedPaise: number; creditedPaise: number; netPaise: number; invoices: number; points: { label: string; value: number }[] }> {
  const totals = await documentTotals(db, staff, period);
  return { ...addUp(totals), points: netPoints(period, totals) };
}

type Lines = { units: unknown; taxable: unknown; cgst: unknown; sgst: unknown; igst: unknown; total: unknown };

/** Lines of invoices and of credit notes, the latter negative, each side already added up by `key`. */
function netLines<Key>(db: Transaction, staff: StaffPrincipal, period: Period, { select, join, key }: { select: Prisma.Sql; join: Prisma.Sql; key: Prisma.Sql }) {
  const side = ({ documents, lines, parent, sign }: typeof INVOICES) => Prisma.sql`
    SELECT ${select}, ${sign}SUM(l.quantity) AS units, ${sign}SUM(l.taxable_paise) AS taxable, ${sign}SUM(l.cgst_paise) AS cgst,
      ${sign}SUM(l.sgst_paise) AS sgst, ${sign}SUM(l.igst_paise) AS igst, ${sign}SUM(l.total_paise) AS total
    FROM ${documents} d JOIN orders o ON o.id = d.order_id JOIN ${lines} l ON ${parent} = d.id ${join}
    WHERE ${issued(staff, period)} GROUP BY ${key}`;
  return db.$queryRaw<(Lines & Key)[]>`${side(INVOICES)} UNION ALL ${side(CREDIT_NOTES)}`;
}

export const salesReport: Builder = async (db, staff, period) => {
  const [totals, rates, products] = await Promise.all([
    documentTotals(db, staff, period),
    netLines<{ rate: number }>(db, staff, period, { select: Prisma.sql`l.tax_rate AS rate`, join: Prisma.empty, key: Prisma.sql`l.tax_rate` }),
    netLines<{ variant: bigint | null; name: string | null; size: string | null; sku: string | null }>(db, staff, period, {
      // The name is a copy made for each order, so one product can have had several.
      select: Prisma.sql`i.variant_id AS variant, MAX(i.product_name) AS name, MAX(i.variant_name) AS size, MAX(i.sku) AS sku`,
      join: Prisma.sql`LEFT JOIN order_items i ON i.id = l.order_item_id`,
      key: Prisma.sql`i.variant_id`,
    }),
  ]);
  const { invoicedPaise, creditedPaise, netPaise, invoices } = addUp(totals);
  const kind = (name: string, business: number) => {
    const only = (rows: Documents[]) => rows.filter((row) => Number(row.business) === business);
    const part = addUp({ invoices: only(totals.invoices), creditNotes: only(totals.creditNotes) });
    return [name, part.invoices, part.invoicedPaise, part.creditedPaise, part.netPaise];
  };

  const delivery = products.filter(({ variant }) => variant === null);
  const ranked = [...groupRows(products.filter(({ variant }) => variant !== null), ({ variant }) => String(variant)).values()]
    .map((rows) => ({ ...rows[0]!, units: sumOf(rows, ({ units }) => units), total: sumOf(rows, ({ total }) => total) }))
    .sort((a, b) => b.total - a.total || b.units - a.units);
  const others = ranked.slice(BEST_SELLERS);

  return {
    title: "Sales",
    explanation: "Invoices issued in this period, minus the credit notes issued in it. A credit note can belong to an invoice of an earlier period, so a day can be below zero. All amounts are in rupees and include GST, unless a column says otherwise.",
    figures: [
      { label: "Net sales", value: netPaise, unit: "money" },
      { label: "Invoiced", value: invoicedPaise, unit: "money" },
      { label: "Credited", value: creditedPaise, unit: "money" },
      { label: "GST, minus credit notes", value: sumOf(totals.invoices, ({ tax }) => tax) - sumOf(totals.creditNotes, ({ tax }) => tax), unit: "money" },
      { label: "Invoices", value: invoices, unit: "number" },
      { label: "Average invoice", value: divide(invoicedPaise, invoices), unit: "money" },
    ],
    chart: { title: chartTitle("Net sales", period), unit: "money", points: netPoints(period, totals) },
    tables: [
      {
        title: "By GST rate",
        columns: [percent("GST rate"), money("Taxable value"), money("CGST"), money("SGST"), money("IGST"), money("Total")],
        rows: [...groupRows(rates, ({ rate }) => String(rate))]
          .map(([rate, rows]) => [Number(rate), sumOf(rows, ({ taxable }) => taxable), sumOf(rows, ({ cgst }) => cgst), sumOf(rows, ({ sgst }) => sgst), sumOf(rows, ({ igst }) => igst), sumOf(rows, ({ total }) => total)])
          .sort((a, b) => a[0]! - b[0]!),
      },
      {
        title: "Best-selling products",
        columns: [text("Product"), text("SKU"), number("Units"), money("Value")],
        rows: [
          ...ranked.slice(0, BEST_SELLERS).map(({ name, size, sku, units, total }) => [`${name}, ${size}`, sku, units, total]),
          ...(others.length ? [[`${others.length} other products`, null, sumOf(others, ({ units }) => units), sumOf(others, ({ total }) => total)]] : []),
          ...(delivery.length ? [["Delivery charges", null, null, sumOf(delivery, ({ total }) => total)]] : []),
        ],
      },
      { title: "Retail and business", columns: [text("Buyers"), number("Invoices"), money("Invoiced"), money("Credited"), money("Net sales")], rows: [kind("Retail", 0), kind("Business", 1)] },
    ],
  };
};
