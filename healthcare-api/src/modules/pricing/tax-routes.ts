import { day, dayInput, idParams, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { addDays, indiaDate, toDay } from "../../lib/dates.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, staffActor, uniqueField } from "../access/actor.js";
import { writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { rateOn } from "./prices.js";

/** 0 to 100%, in hundredths of a percent. */
const basisPoints = z.number().int().min(0).max(10_000);
const taxClassView = z
  .object({
    id: publicId,
    name: z.string(),
    hsnCode: z.string(),
    currentRate: basisPoints.nullable(),
    rates: z.array(z.object({ rateBasisPoints: basisPoints, startsOn: day, endsOn: day.nullable() })),
  })
  .openapi("TaxClass");
const include = { rates: { orderBy: { startsOn: "desc" } } } satisfies Prisma.TaxClassInclude;

const show = (row: Prisma.TaxClassGetPayload<{ include: typeof include }>) => ({
  id: row.publicId,
  name: row.name,
  hsnCode: row.hsnCode,
  currentRate: rateOn(row.rates, indiaDate()),
  rates: row.rates.map((rate) => ({ ...rate, startsOn: toDay(rate.startsOn), endsOn: rate.endsOn && toDay(rate.endsOn) })),
});

export function taxRoutes({ db }: Services): RouteDefinition[] {
  const find = async (tx: Transaction, id: string) => found(await tx.taxClass.findUnique({ where: { publicId: id }, include }), "tax rate");
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/tax-rates",
      summary: "HSN codes with their GST rates",
      access: { kind: "staff", permission: "tax:read" },
      responses: { 200: { description: "Every HSN code", schema: z.object({ data: z.array(taxClassView) }) } },
      handler: async () => ({ data: (await db.taxClass.findMany({ include, orderBy: { hsnCode: "asc" } })).map(show) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/tax-rates",
      summary: "Add an HSN code with its first rate",
      access: { kind: "staff", permission: "tax:create" },
      body: z.object({
        name: text(120),
        hsnCode: z.string().trim().regex(/^(?:\d{4}|\d{6}|\d{8})$/, "An HSN code has 4, 6 or 8 digits."),
        rateBasisPoints: basisPoints,
        startsOn: dayInput,
      }),
      responses: { 201: { description: "Added", schema: taxClassView } },
      handler: ({ staff, body: { rateBasisPoints, startsOn, ...body }, meta }) =>
        uniqueField("hsnCode", "This HSN code has already been added.", db.$transaction(async (tx) => {
          const row = await tx.taxClass.create({ data: { ...body, rates: { create: { rateBasisPoints, startsOn } } }, include });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "tax.created", entity: { type: "tax_class", id: row.publicId }, changes: { hsn: row.hsnCode, rateBasisPoints, startsOn: toDay(startsOn) } });
          return show(row);
        })),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/tax-rates/{id}/rates",
      summary: "Set a new rate from a date. The rate before it ends the day before.",
      access: { kind: "staff", permission: "tax:update" },
      params: idParams,
      body: z.object({ rateBasisPoints: basisPoints, startsOn: dayInput }),
      responses: { 200: { description: "Saved", schema: taxClassView } },
      handler: ({ staff, params, body: { rateBasisPoints, startsOn }, meta }) =>
        busyTransaction(db, async (tx) => {
          await tx.$queryRaw`SELECT id FROM tax_classes WHERE public_id = ${params.id} FOR UPDATE`;
          const row = await find(tx, params.id);
          // Rates already in use stay as they were, so earlier tax can always be explained.
          if (startsOn <= indiaDate()) throw fieldError("startsOn", "A new rate must start tomorrow or later.");
          const [latest] = row.rates;
          if (latest && latest.startsOn > startsOn) throw fieldError("startsOn", "Another rate already starts after this date.");
          if (latest?.startsOn.getTime() === startsOn.getTime()) await tx.taxRate.update({ where: { id: latest.id }, data: { rateBasisPoints } });
          else {
            if (latest) await tx.taxRate.update({ where: { id: latest.id }, data: { endsOn: addDays(startsOn, -1) } });
            await tx.taxRate.create({ data: { taxClassId: row.id, rateBasisPoints, startsOn } });
          }
          await writeAudit(tx, meta, {
            actor: staffActor(staff),
            action: "tax.rate_changed",
            entity: { type: "tax_class", id: params.id },
            changes: { hsn: row.hsnCode, rateBasisPoints: { from: latest?.rateBasisPoints ?? null, to: rateBasisPoints }, startsOn: toDay(startsOn) },
          });
          return show(await find(tx, params.id));
        }),
    }),
  ];
}
