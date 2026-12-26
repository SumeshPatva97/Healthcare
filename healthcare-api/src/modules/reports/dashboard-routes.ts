import { z } from "../../http/openapi.js";
import { orNull } from "../../http/fields.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { addDays, indiaDate } from "../../lib/dates.js";
import type { Services } from "../../lib/services.js";
import { assignedScope, can } from "../access/staff-principal.js";
import { readPeriod, type Period } from "./report.js";
import { netSales } from "./sales.js";

const DAYS = 30;
const figure = z.object({ label: z.string(), unit: z.enum(["number", "money"]), today: z.number(), recent: z.number(), before: z.number() });
const chart = z.object({ title: z.string(), points: z.array(z.object({ label: z.string(), value: z.number() })) });

export function dashboardAdminRoutes({ db }: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/dashboard",
      summary: "How the business is doing: today, the last 30 days and the 30 days before",
      access: { kind: "staff", permission: "dashboard:read" },
      responses: {
        200: {
          description: "Only figures of modules this employee may open, counted over the records they may see",
          schema: z.object({ days: z.number(), figures: z.array(figure), sales: orNull(chart) }).openapi("Dashboard"),
        },
      },
      async handler({ staff }) {
        const today = indiaDate();
        const from = addDays(today, 1 - DAYS);
        const periods = [readPeriod({ from: today, to: today }), readPeriod({ from, to: today }), readPeriod({ from: addDays(from, -DAYS), to: addDays(from, -1) })] as const;
        const scope = assignedScope(staff);
        const inside = ({ start, end }: Period) => ({ gte: start, lt: end });
        const count = async (label: string, allowed: boolean, of: (period: Period) => Promise<number>) => {
          if (!allowed) return [];
          const [now, recent, before] = await Promise.all([of(periods[0]), of(periods[1]), of(periods[2])]);
          return [{ label, unit: "number" as const, today: now, recent, before }];
        };
        const sales = can(staff, "invoices:read") ? await Promise.all([netSales(db, staff, periods[0]), netSales(db, staff, periods[1]), netSales(db, staff, periods[2])]) : null;
        const counts = await Promise.all([
          count("Confirmed orders", can(staff, "orders:read"), (period) => db.order.count({ where: { ...scope, createdAt: inside(period), confirmedAt: { not: null } } })),
          count("New leads", can(staff, "leads:read"), (period) => db.lead.count({ where: { ...scope, createdAt: inside(period) } })),
          // New customers belong to nobody yet, so only people who see everyone get this figure.
          count("New customers", staff.scope === "ALL" && can(staff, "customers:read"), (period) => db.customer.count({ where: { createdAt: inside(period), emailVerifiedAt: { not: null } } })),
        ]);
        return {
          days: DAYS,
          figures: [...(sales ? [{ label: "Net sales", unit: "money" as const, today: sales[0].netPaise, recent: sales[1].netPaise, before: sales[2].netPaise }] : []), ...counts.flat()],
          sales: sales && { title: "Net sales by day", points: sales[1].points },
        };
      },
    }),
  ];
}
