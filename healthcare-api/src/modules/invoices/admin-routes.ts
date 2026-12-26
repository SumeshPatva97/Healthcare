import { day, dayInput, idParams, listOf, pageOf, pageQuery, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { daysBetween, toDay } from "../../lib/dates.js";
import type { Services } from "../../lib/services.js";
import { found, staffActor } from "../access/actor.js";
import { assignedScope } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { GST_STATES } from "../settings/settings.js";
import { creditNoteInclude, invoiceInclude, showCreditNote, showInvoice, taxDocumentView } from "./views.js";

const row = z.object({ id: publicId, number: z.string(), issuedOn: day, buyerName: z.string(), order: z.object({ id: publicId, number: z.string() }), totalPaise: z.number() }).openapi("TaxDocumentRow");
const listQuery = z.object({ ...pageQuery, from: dayInput.optional(), to: dayInput.optional() });

/** Text for one cell. A leading sign would make a spreadsheet run the text as a formula. */
export function csvCell(value: string | number): string {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const rupees = (paise: number) => (paise / 100).toFixed(2);
const HEADINGS = ["Document", "Number", "Date", "Against invoice", "Order", "Buyer", "Buyer GSTIN", "Place of supply", "Description", "HSN/SAC", "Quantity", "GST %", "Taxable value", "CGST", "SGST", "IGST", "Total"];

/** One line for each product, as accounting software expects. */
export const toCsv = (documents: z.output<typeof taxDocumentView>[]) =>
  [
    HEADINGS,
    ...documents.flatMap((doc) =>
      doc.lines.map((line) => [
        doc.kind === "INVOICE" ? "Invoice" : "Credit note", doc.number, doc.issuedOn, doc.against?.number ?? "", doc.orderNumber, doc.buyer.name, doc.buyer.gstin ?? "",
        `${doc.placeOfSupply} ${GST_STATES[doc.placeOfSupply as keyof typeof GST_STATES] ?? ""}`.trim(), line.description, line.hsnCode, line.quantity, line.taxRate / 100,
        rupees(line.taxablePaise), rupees(line.cgstPaise), rupees(line.sgstPaise), rupees(line.igstPaise), rupees(line.totalPaise),
      ]),
    ),
  ]
    .map((cells) => cells.map(csvCell).join(","))
    .join("\r\n");

export function invoiceAdminRoutes({ db }: Services): RouteDefinition[] {
  const read = { kind: "staff", permission: "invoices:read" } as const;
  const between = (from?: Date, to?: Date) => (from || to ? { issuedOn: { ...(from && { gte: from }), ...(to && { lte: to }) } } : {});
  const search = (q?: string) => (q ? { OR: [{ number: { contains: q } }, { order: { number: { startsWith: q } } }, { order: { businessName: { contains: q } } }, { order: { addresses: { some: { name: { contains: q } } } } }] } : {});
  const showRow = ({ publicId: id, number, issuedOn, order, totalPaise }: { publicId: string; number: string; issuedOn: Date; order: { publicId: string; number: string }; totalPaise: number }, buyer: Prisma.JsonValue) => ({
    id, number, issuedOn: toDay(issuedOn), buyerName: (buyer as { name: string }).name, order: { id: order.publicId, number: order.number }, totalPaise,
  });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/invoices",
      summary: "Invoices, newest first",
      access: read,
      query: listQuery,
      responses: { 200: { description: "Invoices of orders this employee may see", schema: listOf(row) } },
      async handler({ staff, query }) {
        const where: Prisma.InvoiceWhereInput = { AND: [{ order: assignedScope(staff) }, between(query.from, query.to), search(query.q)] };
        const [rows, total] = await Promise.all([db.invoice.findMany({ where, include: { order: true }, orderBy: { id: "desc" }, ...pageOf(query) }), db.invoice.count({ where })]);
        return { data: rows.map((item) => showRow(item, item.buyer)), meta: { page: query.page, pageSize: query.pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/credit-notes",
      summary: "Credit notes, newest first",
      access: read,
      query: listQuery,
      responses: { 200: { description: "Credit notes of orders this employee may see", schema: listOf(row) } },
      async handler({ staff, query }) {
        const where: Prisma.CreditNoteWhereInput = { AND: [{ order: assignedScope(staff) }, between(query.from, query.to), search(query.q)] };
        const [rows, total] = await Promise.all([db.creditNote.findMany({ where, include: { order: true, invoice: true }, orderBy: { id: "desc" }, ...pageOf(query) }), db.creditNote.count({ where })]);
        return { data: rows.map((item) => showRow(item, item.invoice.buyer)), meta: { page: query.page, pageSize: query.pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/invoices/export",
      summary: "Invoices or credit notes as a CSV file for accounting software",
      access: { kind: "staff", permission: "invoices:export" },
      query: z.object({ from: dayInput, to: dayInput, kind: z.enum(["INVOICES", "CREDIT_NOTES"]) }),
      responses: { 200: { description: "A CSV file, one line for each product" } },
      async handler({ staff, query: { from, to, kind }, res, meta }) {
        if (to < from) throw fieldError("to", "The last day must not be before the first.");
        if (daysBetween(from, to) > 100) throw fieldError("to", "Export up to 100 days at a time.");
        const where = { AND: [{ order: assignedScope(staff) }, between(from, to)] };
        const documents =
          kind === "INVOICES"
            ? (await db.invoice.findMany({ where, include: invoiceInclude, orderBy: { id: "asc" } })).map(showInvoice)
            : (await db.creditNote.findMany({ where, include: creditNoteInclude, orderBy: { id: "asc" } })).map(showCreditNote);
        await writeAudit(db, meta, { actor: staffActor(staff), action: "invoices.exported", entity: { type: "invoice" }, changes: { kind, from: toDay(from), to: toDay(to), documents: documents.length } });
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="healtheasy-${kind === "INVOICES" ? "invoices" : "credit-notes"}-${toDay(from)}-${toDay(to)}.csv"`);
        // The mark at the start makes Excel read names in any language correctly.
        return Buffer.from(`\uFEFF${toCsv(documents)}`);
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/invoices/{id}",
      summary: "One invoice",
      access: read,
      params: idParams,
      responses: { 200: { description: "Everything to print", schema: taxDocumentView } },
      handler: async ({ staff, params }) => showInvoice(found(await db.invoice.findFirst({ where: { publicId: params.id, order: assignedScope(staff) }, include: invoiceInclude }), "invoice")),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/credit-notes/{id}",
      summary: "One credit note",
      access: read,
      params: idParams,
      responses: { 200: { description: "Everything to print", schema: taxDocumentView } },
      handler: async ({ staff, params }) => showCreditNote(found(await db.creditNote.findFirst({ where: { publicId: params.id, order: assignedScope(staff) }, include: creditNoteInclude }), "credit note")),
    }),
  ];
}
