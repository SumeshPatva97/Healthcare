import { Prisma, type LeadSource, type LeadStatus } from "../../generated/prisma/client.js";
import { chartTitle, groupRows, number, percent, pointsOf, share, sumOf, text, type Builder } from "./builder.js";
import { fillPoints, groupedBy, indiaTime, scopeSql } from "./report.js";

const SOURCES: Record<LeadSource, string> = {
  CONTACT_FORM: "Contact form", PRODUCT_FORM: "Product question", FEEDBACK_FORM: "Feedback form", BUSINESS_APPLICATION: "Business application", NEWSLETTER: "Newsletter sign-up",
  PHONE: "Phone call", WALK_IN: "Walk-in", REFERRAL: "Referral", EVENT: "Event", OTHER: "Other",
};
const STATUS: Record<LeadStatus, string> = { NEW: "New", CONTACTED: "Contacted", INTERESTED: "Interested", FOLLOW_UP: "Follow up", QUALIFIED: "Qualified", CONVERTED: "Converted", LOST: "Lost" };
type Row = { label: string; source: LeadSource; status: LeadStatus; employee: bigint | null; name: string | null; count: unknown };

export const leadsReport: Builder = async (db, staff, period) => {
  const within = (column: Prisma.Sql) => Prisma.sql`${column} >= ${period.start} AND ${column} < ${period.end} AND ${scopeSql(staff, Prisma.sql`l.assigned_staff_id`)}`;
  const [rows, [conversions]] = await Promise.all([
    db.$queryRaw<Row[]>`
      SELECT ${groupedBy(period, indiaTime(Prisma.sql`l.created_at`))} AS label, l.source, l.status, l.assigned_staff_id AS employee, s.name, COUNT(*) AS count
      FROM leads l LEFT JOIN staff_users s ON s.id = l.assigned_staff_id
      WHERE ${within(Prisma.sql`l.created_at`)} GROUP BY label, l.source, l.status, l.assigned_staff_id, s.name`,
    db.$queryRaw<{ count: unknown }[]>`SELECT COUNT(*) AS count FROM leads l WHERE ${within(Prisma.sql`l.converted_at`)}`,
  ]);
  const leads = (some: Row[]) => sumOf(some, ({ count }) => count);
  const converted = (some: Row[]) => leads(some.filter(({ status }) => status === "CONVERTED"));
  const line = (name: string, some: Row[]) => [name, leads(some), converted(some), share(converted(some), leads(some))];
  const columns = (label: string) => [text(label), number("New leads"), number("Converted so far"), percent("Share converted")];

  return {
    title: "Leads",
    explanation: "Leads that came in during this period, with the status and employee they have now. \"Converted in this period\" counts every lead that became a customer in the period, also when it came in earlier.",
    figures: [
      { label: "New leads", value: leads(rows), unit: "number" },
      { label: "Of these, converted so far", value: converted(rows), unit: "number" },
      { label: "Share converted so far", value: share(converted(rows), leads(rows)), unit: "percent" },
      { label: "Converted in this period", value: Number(conversions!.count), unit: "number" },
    ],
    chart: { title: chartTitle("New leads", period), unit: "number", points: fillPoints(period, pointsOf(rows, ({ count }) => count)) },
    tables: [
      { title: "By source", columns: columns("Source"), rows: Object.entries(SOURCES).map(([source, name]) => line(name, rows.filter((row) => row.source === source))) },
      { title: "By status now", columns: [text("Status"), number("Leads")], rows: Object.entries(STATUS).map(([status, name]) => [name, leads(rows.filter((row) => row.status === status))]) },
      {
        title: "By employee",
        columns: columns("Employee"),
        rows: [...groupRows(rows, ({ employee }) => String(employee)).values()].map((some) => line(some[0]!.name ?? "Nobody yet", some)).sort((a, b) => Number(b[1]) - Number(a[1])),
      },
    ],
  };
};
