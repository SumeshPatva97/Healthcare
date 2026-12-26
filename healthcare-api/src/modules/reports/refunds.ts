import { Prisma, type RefundMethod, type RefundStatus } from "../../generated/prisma/client.js";
import { chartTitle, money, number, pointsOf, sumOf, text, type Builder, type Table } from "./builder.js";
import { fillPoints, groupedBy, indiaTime, scopeSql } from "./report.js";

const STATUS: Record<RefundStatus, string> = { REQUESTED: "Waiting for approval", APPROVED: "Approved, not paid yet", COMPLETED: "Paid back", REJECTED: "Rejected" };
const METHODS: Record<RefundMethod, string> = { ORIGINAL: "To the original payment", MANUAL: "By staff, to a bank account or UPI" };
const SOURCES = { RETURN: "Return", CANCELLED: "Cancelled order", UNDELIVERED: "Came back undelivered", OTHER: "Other, started by staff" };
type Source = keyof typeof SOURCES;
type Row = { label: string; status: RefundStatus; method: RefundMethod; source: Source; count: unknown; amount: unknown; seconds: unknown };
const DAY_SECONDS = 86_400;

export const refundsReport: Builder = async (db, staff, period) => {
  // A refund has no kind of its own, so the reason is read from the return and the order it belongs to.
  const refunds = (moment: Prisma.Sql, extra: Prisma.Sql) => db.$queryRaw<Row[]>`
    SELECT ${groupedBy(period, indiaTime(moment))} AS label, r.status, r.method,
      CASE WHEN r.return_request_id IS NOT NULL THEN 'RETURN' WHEN o.status IN ('CANCELLED', 'UNDELIVERED') THEN o.status ELSE 'OTHER' END AS source,
      COUNT(*) AS count, SUM(r.amount_paise) AS amount, COALESCE(SUM(TIMESTAMPDIFF(SECOND, r.created_at, r.completed_at)), 0) AS seconds
    FROM refunds r JOIN orders o ON o.id = r.order_id
    WHERE ${moment} >= ${period.start} AND ${moment} < ${period.end} AND ${extra} AND ${scopeSql(staff, Prisma.sql`o.assigned_staff_id`)}
    GROUP BY label, r.status, r.method, source`;
  const [requested, paid] = await Promise.all([
    refunds(Prisma.sql`r.created_at`, Prisma.sql`TRUE`),
    refunds(Prisma.sql`r.completed_at`, Prisma.sql`r.status = 'COMPLETED'`),
  ]);
  const count = (rows: Row[]) => sumOf(rows, (row) => row.count);
  const amount = (rows: Row[]) => sumOf(rows, (row) => row.amount);
  const waiting = requested.filter(({ status }) => status === "REQUESTED" || status === "APPROVED");
  const rejected = requested.filter(({ status }) => status === "REJECTED");
  const split = (title: string, label: string, names: Record<string, string>, field: "method" | "source"): Table => ({
    title,
    columns: [text(label), number("Requested"), money("Amount requested"), number("Paid back"), money("Amount paid back")],
    rows: Object.entries(names).map(([key, name]) => {
      const [asked, done] = [requested, paid].map((rows) => rows.filter((row) => row[field] === key)) as [Row[], Row[]];
      return [name, count(asked), amount(asked), count(done), amount(done)];
    }),
  });

  return {
    title: "Refunds",
    explanation: "\"Requested\" counts refunds asked for in this period. Of these, \"waiting\" and \"rejected\" show how they stand now. \"Paid back\" counts refunds that were paid in this period, also when they were requested earlier.",
    figures: [
      { label: "Paid back", value: amount(paid), unit: "money" },
      { label: "Refunds paid back", value: count(paid), unit: "number" },
      { label: "Requested", value: amount(requested), unit: "money" },
      { label: "Refunds requested", value: count(requested), unit: "number" },
      { label: "Waiting", value: amount(waiting), unit: "money" },
      { label: "Rejected", value: amount(rejected), unit: "money" },
      // Without a paid refund there is no average, and 0 would read as "at once".
      ...(paid.length ? [{ label: "Average days until paid back", value: Math.round((sumOf(paid, (row) => row.seconds) / count(paid) / DAY_SECONDS) * 10) / 10, unit: "number" as const }] : []),
    ],
    chart: { title: chartTitle("Paid back", period), unit: "money", points: fillPoints(period, pointsOf(paid, (row) => row.amount)) },
    tables: [
      {
        title: "Requested in this period, by status now",
        columns: [text("Status"), number("Refunds"), money("Amount")],
        rows: Object.entries(STATUS).map(([status, name]) => {
          const rows = requested.filter((row) => row.status === status);
          return [name, count(rows), amount(rows)];
        }),
      },
      split("By reason", "Reason", SOURCES, "source"),
      split("By method", "Method", METHODS, "method"),
    ],
  };
};
