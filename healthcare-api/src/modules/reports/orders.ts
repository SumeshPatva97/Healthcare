import { Prisma, type OrderStatus, type PaymentMethod } from "../../generated/prisma/client.js";
import { GST_STATES } from "../settings/settings.js";
import { chartTitle, divide, money, number, pointsOf, sumOf, text, type Builder } from "./builder.js";
import { fillPoints, groupedBy, indiaTime, scopeSql } from "./report.js";

const CONFIRMED: [OrderStatus, string][] = [
  ["CONFIRMED", "To dispatch"],
  ["DISPATCHED", "Dispatched"],
  ["DELIVERED", "Delivered"],
  ["UNDELIVERED", "Came back undelivered"],
  ["CANCELLED", "Cancelled after confirmation"],
];
const NEVER_CONFIRMED: [OrderStatus, string][] = [
  ["PENDING", "Not counted: still waiting to be confirmed"],
  ["EXPIRED", "Not counted: not paid or confirmed in time"],
  ["CANCELLED", "Not counted: cancelled before confirmation"],
];
const PAYMENT: Record<PaymentMethod, string> = { ONLINE: "Online", COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer" };

type Row = { label: string; status: OrderStatus; method: PaymentMethod; business: unknown; confirmed: unknown; count: unknown; total: unknown };

export const ordersReport: Builder = async (db, staff, period) => {
  const placed = Prisma.sql`o.created_at >= ${period.start} AND o.created_at < ${period.end} AND ${scopeSql(staff, Prisma.sql`o.assigned_staff_id`)}`;
  const [rows, states, [items]] = await Promise.all([
    db.$queryRaw<Row[]>`
      SELECT ${groupedBy(period, indiaTime(Prisma.sql`o.created_at`))} AS label, o.status, o.payment_method AS method, o.organisation_id IS NOT NULL AS business,
        o.confirmed_at IS NOT NULL AS confirmed, COUNT(*) AS count, SUM(o.total_paise) AS total
      FROM orders o WHERE ${placed} GROUP BY label, o.status, method, business, confirmed`,
    db.$queryRaw<{ state: string; count: unknown; total: unknown }[]>`
      SELECT o.place_of_supply AS state, COUNT(*) AS count, SUM(o.total_paise) AS total
      FROM orders o WHERE ${placed} AND o.confirmed_at IS NOT NULL GROUP BY o.place_of_supply ORDER BY total DESC, state`,
    db.$queryRaw<{ units: unknown }[]>`SELECT COALESCE(SUM(i.quantity), 0) AS units FROM orders o JOIN order_items i ON i.order_id = o.id WHERE ${placed} AND o.confirmed_at IS NOT NULL`,
  ]);
  const confirmed = rows.filter((row) => Number(row.confirmed) === 1);
  const never = rows.filter((row) => Number(row.confirmed) === 0);
  const orders = (some: Row[]) => sumOf(some, ({ count }) => count);
  const value = (some: Row[]) => sumOf(some, ({ total }) => total);
  const line = (label: string, some: Row[]) => [label, orders(some), value(some)];
  const byStatus = (from: Row[], statuses: [OrderStatus, string][]) => statuses.map(([status, label]) => line(label, from.filter((row) => row.status === status)));
  const columns = (label: string) => [text(label), number("Orders"), money("Value")];

  return {
    title: "Orders",
    explanation: "Orders placed in this period that were confirmed: paid, or agreed by phone for cash on delivery. They stay counted when they are cancelled or come back later. Values are what the buyer agreed to pay, GST and delivery included, before any refund.",
    figures: [
      { label: "Orders", value: orders(confirmed), unit: "number" },
      { label: "Value", value: value(confirmed), unit: "money" },
      { label: "Average order", value: divide(value(confirmed), orders(confirmed)), unit: "money" },
      { label: "Units ordered", value: Number(items!.units), unit: "number" },
      { label: "Cancelled after confirmation", value: orders(confirmed.filter(({ status }) => status === "CANCELLED")), unit: "number" },
      { label: "Came back undelivered", value: orders(confirmed.filter(({ status }) => status === "UNDELIVERED")), unit: "number" },
    ],
    chart: { title: chartTitle("Orders", period), unit: "number", points: fillPoints(period, pointsOf(confirmed, ({ count }) => count)) },
    tables: [
      { title: "By status now", columns: columns("Status"), rows: [...byStatus(confirmed, CONFIRMED), ...byStatus(never, NEVER_CONFIRMED)] },
      { title: "By payment method", columns: columns("Payment"), rows: Object.entries(PAYMENT).map(([method, label]) => line(label, confirmed.filter((row) => row.method === method))) },
      { title: "Retail and business", columns: columns("Buyers"), rows: [["Retail", 0] as const, ["Business", 1] as const].map(([label, business]) => line(label, confirmed.filter((row) => Number(row.business) === business))) },
      { title: "By delivery state", columns: columns("State"), rows: states.map(({ state, count, total }) => [GST_STATES[state as keyof typeof GST_STATES] ?? state, Number(count), Number(total)]) },
    ],
  };
};
