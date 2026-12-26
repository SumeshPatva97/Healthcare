import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import type { Services } from "../../lib/services.js";
import { EXPORTS } from "./exports.js";
import { fileFormat, sendFile } from "./files.js";
import { periodQuery, readPeriod } from "./report.js";

const datedQuery = z.object({ ...periodQuery, format: fileFormat.default("csv") });
const undatedQuery = datedQuery.pick({ format: true });

export function exportAdminRoutes(services: Services): RouteDefinition[] {
  return EXPORTS.map(({ list, title, permission, dated, sheet }) =>
    defineRoute({
      method: "get",
      path: `/v1/admin/exports/${list}`,
      summary: `${title} as a file, ${dated ? "for the days on which they were created" : "as they are now"}`,
      access: { kind: "staff", permission },
      query: dated ? datedQuery : undatedQuery,
      responses: { 200: { description: "A CSV or Excel file with the rows this employee may see" } },
      handler({ query, ...caller }) {
        const { from, to, start, end } = readPeriod({ from: undefined, to: undefined, ...query });
        const days = dated ? { from: toDay(from), to: toDay(to) } : null;
        return sendFile(services, {
          caller,
          format: query.format,
          fileName: `healtheasy-${list}-${days ? `${days.from}-${days.to}` : toDay(indiaDate())}`,
          audit: { action: "list.exported", entity: { type: "list" }, changes: { list, ...days } },
          sheets: async () => [await sheet({ db: services.db, staff: caller.staff, created: { createdAt: { gte: start, lt: end } } })],
        });
      },
    }),
  );
}
