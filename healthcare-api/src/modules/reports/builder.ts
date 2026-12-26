import type { Transaction } from "../../lib/services.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import type { Period, Report } from "./report.js";

export type ReportBody = Omit<Report, "report" | "from" | "to">;
export type Builder = (db: Transaction, staff: StaffPrincipal, period: Period) => Promise<ReportBody>;
export type Table = ReportBody["tables"][number];

/** Adds up one field. MySQL gives counts as BigInt and sums as Decimal. */
export const sumOf = <Row>(rows: Row[], field: (row: Row) => unknown): number => rows.reduce((total, row) => total + Number(field(row)), 0);
/** 0 when there is nothing to divide by. */
export const divide = (amount: number, by: number) => (by ? Math.round(amount / by) : 0);
/** Parts of a whole in hundredths of a percent, as `unit: "percent"` expects. */
export const share = (part: number, whole: number) => divide(part * 10_000, whole);

/** Rows by key, in the order the keys first appear. */
export function groupRows<Row>(rows: Row[], key: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

/** Points for the chart from rows that carry the day or month as `label`. */
export const pointsOf = <Row extends { label: string }>(rows: Row[], field: (row: Row) => unknown) =>
  [...groupRows(rows, ({ label }) => label)].map(([label, group]) => ({ label, value: sumOf(group, field) }));

export const chartTitle = (text: string, { step }: Period) => `${text} by ${step}`;

const column = (type: Table["columns"][number]["type"]) => (label: string) => ({ label, type });
export const [text, number, money, percent] = [column("text"), column("number"), column("money"), column("percent")];
