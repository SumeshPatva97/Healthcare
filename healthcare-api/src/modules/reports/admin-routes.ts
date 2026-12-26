import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { toDay } from "../../lib/dates.js";
import type { Services } from "../../lib/services.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import type { Builder, ReportBody } from "./builder.js";
import { fileFormat, sendFile, type Sheet } from "./files.js";
import { leadsReport } from "./leads.js";
import { ordersReport } from "./orders.js";
import { refundsReport } from "./refunds.js";
import { periodQuery, readPeriod, reportView, type Period } from "./report.js";
import { salesReport } from "./sales.js";
import { nearExpiryPeriod, nearExpiryReport, stockReport } from "./stock.js";

const BUILDERS = { sales: salesReport, orders: ordersReport, stock: stockReport, "near-expiry": nearExpiryReport, refunds: refundsReport, leads: leadsReport } satisfies Record<string, Builder>;
type ReportKey = keyof typeof BUILDERS;
const params = z.object({ report: z.enum(Object.keys(BUILDERS) as [ReportKey, ...ReportKey[]]) });

const SIGNS = { money: "₹", percent: "%", number: null, text: null };

/** The whole report as tables. The figures have different units, so theirs stands beside each value. */
function sheetsOf({ title, figures, chart, tables }: ReportBody, { step }: Period): Sheet[] {
  return [
    {
      title: `${title} figures`,
      columns: [{ label: "Figure", type: "text" }, { label: "Value", type: "number" }, { label: "Unit", type: "text" }],
      rows: figures.map(({ label, value, unit }) => [label, unit === "money" || unit === "percent" ? value / 100 : value, SIGNS[unit]]),
    },
    ...(chart ? [{ title: chart.title, columns: [{ label: step === "day" ? "Day" : "Month", type: "text" as const }, { label: "Value", type: chart.unit }], rows: chart.points.map(({ label, value }) => [label, value]) }] : []),
    ...tables,
  ];
}

export function reportAdminRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  const periodOf = (report: ReportKey, query: { from?: Date | undefined; to?: Date | undefined }) => (report === "near-expiry" ? nearExpiryPeriod(db, query) : readPeriod(query));
  const build = (report: ReportKey, staff: StaffPrincipal, period: Period) => BUILDERS[report](db, staff, period);

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/reports/{report}",
      summary: "One report over a period of up to a year",
      access: { kind: "staff", permission: "reports:read" },
      params,
      query: z.object(periodQuery),
      responses: { 200: { description: "Figures, a chart and tables over the records this employee may see", schema: reportView } },
      async handler({ staff, params: { report }, query }) {
        const period = await periodOf(report, query);
        return { ...(await build(report, staff, period)), report, from: toDay(period.from), to: toDay(period.to) };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/reports/{report}/export",
      summary: "One report as a CSV or Excel file",
      access: { kind: "staff", permission: "reports:export" },
      params,
      query: z.object({ ...periodQuery, format: fileFormat }),
      responses: { 200: { description: "The figures, the points of the chart and every table" } },
      async handler({ staff, params: { report }, query: { format, ...query }, res, meta }) {
        const period = await periodOf(report, query);
        const [from, to] = [toDay(period.from), toDay(period.to)];
        return sendFile(services, {
          caller: { staff, meta, res },
          format,
          fileName: `healtheasy-${report}-${from}-${to}`,
          audit: { action: "report.exported", entity: { type: "report" }, changes: { report, from, to } },
          sheets: async () => sheetsOf(await build(report, staff, period), period),
        });
      },
    }),
  ];
}
