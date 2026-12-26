import { day, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { toDay } from "../../lib/dates.js";
import { postalAddressView } from "../customers/address.js";

const amounts = { taxablePaise: z.number(), cgstPaise: z.number(), sgstPaise: z.number(), igstPaise: z.number(), totalPaise: z.number() };
/** An invoice or a credit note, with everything that must be printed on it. */
export const taxDocumentView = z
  .object({
    id: publicId,
    kind: z.enum(["INVOICE", "CREDIT_NOTE"]),
    number: z.string(),
    issuedOn: day,
    orderNumber: z.string(),
    /** On a credit note: the invoice it corrects, and why. */
    against: z.object({ number: z.string(), issuedOn: day, reason: z.string() }).nullable(),
    seller: z.object({ legalName: z.string(), gstin: z.string(), address: z.string(), email: z.string(), phone: z.string(), fssaiLicence: z.string(), stateCode: z.string() }),
    buyer: z.object({ name: z.string(), gstin: z.string().nullable(), billing: postalAddressView, shipping: postalAddressView }),
    placeOfSupply: z.string(),
    /** With IGST when true, otherwise with CGST and SGST. */
    interState: z.boolean(),
    lines: z.array(z.object({ description: z.string(), hsnCode: z.string(), quantity: z.number(), taxRate: z.number(), ...amounts })),
    ...amounts,
  })
  .openapi("TaxDocument");
type View = z.output<typeof taxDocumentView>;

export const invoiceInclude = { lines: { orderBy: { id: "asc" } }, order: { select: { publicId: true, number: true } } } satisfies Prisma.InvoiceInclude;
export const creditNoteInclude = { ...invoiceInclude, invoice: true } satisfies Prisma.CreditNoteInclude;

export const showInvoice = (row: Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>): View => ({
  ...row,
  id: row.publicId,
  kind: "INVOICE",
  issuedOn: toDay(row.issuedOn),
  orderNumber: row.order.number,
  against: null,
  seller: row.seller as View["seller"],
  buyer: row.buyer as View["buyer"],
});

export const showCreditNote = ({ invoice, ...row }: Prisma.CreditNoteGetPayload<{ include: typeof creditNoteInclude }>): View => ({
  ...row,
  id: row.publicId,
  kind: "CREDIT_NOTE",
  issuedOn: toDay(row.issuedOn),
  orderNumber: row.order.number,
  against: { number: invoice.number, issuedOn: toDay(invoice.issuedOn), reason: row.reason },
  seller: invoice.seller as View["seller"],
  buyer: invoice.buyer as View["buyer"],
  placeOfSupply: invoice.placeOfSupply,
  interState: invoice.interState,
});
