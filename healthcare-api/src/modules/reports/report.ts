import { day, dayInput } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { Prisma } from "../../generated/prisma/client.js";
import { addDays, daysBetween, indiaDate, toDay } from "../../lib/dates.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { fieldError } from "../customers/helpers.js";

/** Every report has this one form, so a single page, CSV file and Excel file can show all of them. */
const unit = z.enum(["text", "number", "money", "percent"]);
export const reportView = z
  .object({
    report: z.string(),
    title: z.string(),
    /** What the figures count, in one or two plain sentences. */
    explanation: z.string(),
    from: day,
    to: day,
    figures: z.array(z.object({ label: z.string(), value: z.number(), unit })),
    /** One bar for each day, or for each month of a long period. Days without anything are there with 0. */
    chart: z.object({ title: z.string(), unit, points: z.array(z.object({ label: z.string(), value: z.number() })) }).nullable(),
    tables: z.array(
      z.object({ title: z.string(), columns: z.array(z.object({ label: z.string(), type: unit })), rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))) }),
    ),
  })
  .openapi("Report");
export type Report = z.output<typeof reportView>;

export const periodQuery = { from: dayInput.optional(), to: dayInput.optional() };
export type Period = {
  /** First and last day in India, as midnight UTC. DATE columns use the same form. */
  from: Date;
  to: Date;
  /** The same period for DATETIME columns, from `start` up to but not including `end`. */
  start: Date;
  end: Date;
  /** Long periods are shown by month. */
  step: "day" | "month";
};
const INDIA = 330 * 60_000;
const LONGEST = 366;

/** Without dates: from the first of this month until today. */
export function readPeriod(query: { from?: Date | undefined; to?: Date | undefined }): Period {
  const to = query.to ?? indiaDate();
  const from = query.from ?? new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
  if (to < from) throw fieldError("to", "The last day must not be before the first.");
  if (daysBetween(from, to) >= LONGEST) throw fieldError("to", "Choose a period of up to one year.");
  return { from, to, start: new Date(from.getTime() - INDIA), end: new Date(addDays(to, 1).getTime() - INDIA), step: daysBetween(from, to) > 62 ? "month" : "day" };
}

/** Groups a DATE column, or with `indiaTime` a DATETIME column, into "2026-12-31" or "2026-12". */
export const groupedBy = ({ step }: Period, column: Prisma.Sql) => Prisma.sql`DATE_FORMAT(${column}, ${Prisma.raw(step === "day" ? "'%Y-%m-%d'" : "'%Y-%m'")})`;
/** A moment, as the date and time in India. */
export const indiaTime = (column: Prisma.Sql) => Prisma.sql`DATE_ADD(${column}, INTERVAL 330 MINUTE)`;

/** Every day or month of the period, with 0 where the database had no row. */
export function fillPoints({ from, to, step }: Period, rows: { label: string; value: number }[]): { label: string; value: number }[] {
  const values = new Map(rows.map(({ label, value }) => [label, value]));
  const labels = new Set<string>();
  for (let date = from; date <= to; date = addDays(date, 1)) labels.add(toDay(date).slice(0, step === "day" ? 10 : 7));
  return [...labels].map((label) => ({ label, value: values.get(label) ?? 0 }));
}

/** The same rule as `assignedScope`, for SQL. `column` is the assigned employee, such as `o.assigned_staff_id`. */
export function scopeSql(staff: StaffPrincipal, column: Prisma.Sql): Prisma.Sql {
  if (staff.scope === "ALL") return Prisma.sql`TRUE`;
  if (staff.scope === "OWN") return Prisma.sql`${column} = ${staff.id}`;
  return Prisma.sql`(${column} IS NULL OR ${column} = ${staff.id} OR ${column} IN (SELECT id FROM staff_users WHERE manager_id = ${staff.id}))`;
}
