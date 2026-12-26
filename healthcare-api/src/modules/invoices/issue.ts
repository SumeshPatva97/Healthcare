import type { Invoice } from "../../generated/prisma/client.js";
import { indiaDate } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Transaction } from "../../lib/services.js";
import { splitTax } from "../orders/money.js";
import { addressOf, type FullOrder } from "../orders/views.js";
import type { RefundLine } from "../payments/refunds.js";
import { readSetting } from "../settings/settings.js";

/** GST code for delivery services. */
const DELIVERY_SAC = "996812";
const DELIVERY = "Delivery charge";

/** India's financial year runs from April to March: "26-27". */
export function financialYear(day: Date): string {
  const start = day.getUTCMonth() >= 3 ? day.getUTCFullYear() : day.getUTCFullYear() - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Takes the next number. The row stays locked until the document is saved, so numbers have no gaps and no repeats. */
async function takeNumber(tx: Transaction, kind: "HE" | "HC", day: Date): Promise<string> {
  const prefix = `${kind}/${financialYear(day)}`;
  await tx.invoiceSeries.createMany({ data: [{ prefix }], skipDuplicates: true });
  const [row] = await tx.$queryRaw<{ next: number }[]>`SELECT next_number AS next FROM invoice_series WHERE prefix = ${prefix} FOR UPDATE`;
  await tx.invoiceSeries.update({ where: { prefix }, data: { nextNumber: { increment: 1 } } });
  return `${prefix}/${String(row!.next).padStart(6, "0")}`;
}

/** The seller's details, or a clear message when an invoice cannot be written yet. */
export async function sellerDetails(tx: Transaction) {
  const { legalName, gstin, address, email, phone, fssaiLicence, dispatchState } = await readSetting(tx, "business");
  if (!legalName || !gstin || !address || !dispatchState) {
    throw new AppError("CONFLICT", "An invoice needs the company name, GSTIN, address and sending state. Fill them in under Settings first.");
  }
  return { legalName, gstin, address, email, phone, fssaiLicence, stateCode: dispatchState };
}

const add = <T extends { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number }>(lines: T[]) => {
  const sum = (field: "taxablePaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "totalPaise") => lines.reduce((total, line) => total + line[field], 0);
  return { taxablePaise: sum("taxablePaise"), cgstPaise: sum("cgstPaise"), sgstPaise: sum("sgstPaise"), igstPaise: sum("igstPaise"), totalPaise: sum("totalPaise") };
};

function deliveryOf(order: FullOrder) {
  const goods = order.items.reduce((sum, item) => ({ tax: sum.tax + item.taxPaise, total: sum.total + item.totalPaise }), { tax: 0, total: 0 });
  const totalPaise = order.totalPaise - goods.total;
  const taxPaise = order.taxPaise - goods.tax;
  return { totalPaise, taxPaise, taxablePaise: totalPaise - taxPaise };
}

/** Issues the GST invoice for an order that is being dispatched (A-013). */
export async function issueInvoice(tx: Transaction, order: FullOrder, batchNumbers: Map<bigint, string[]>): Promise<Invoice> {
  const seller = await sellerDetails(tx);
  const issuedOn = indiaDate();
  const interState = seller.stateCode !== order.placeOfSupply;
  const delivery = deliveryOf(order);
  const line = ({ taxPaise, ...rest }: { taxPaise: number; taxablePaise: number; totalPaise: number; orderItemId: bigint | null; description: string; hsnCode: string; quantity: number; taxRate: number }) => ({
    ...rest,
    ...splitTax(taxPaise, interState),
  });
  const lines = order.items.map((item) => {
    const batches = batchNumbers.get(item.id);
    return line({
      orderItemId: item.id,
      description: `${item.productName}, ${item.variantName}${batches ? ` (batch ${batches.join(", ")})` : ""}`.slice(0, 400),
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      taxRate: item.taxRate,
      taxablePaise: item.taxablePaise,
      taxPaise: item.taxPaise,
      totalPaise: item.totalPaise,
    });
  });
  if (delivery.totalPaise > 0) lines.push(line({ orderItemId: null, description: DELIVERY, hsnCode: DELIVERY_SAC, quantity: 1, taxRate: order.shippingTaxRate, ...delivery }));
  const buyer = { name: order.businessName ?? addressOf(order, "BILLING").name, gstin: order.gstin, billing: addressOf(order, "BILLING"), shipping: addressOf(order, "SHIPPING") };
  return tx.invoice.create({
    data: { number: await takeNumber(tx, "HE", issuedOn), orderId: order.id, issuedOn, seller, buyer, placeOfSupply: order.placeOfSupply, interState, ...add(lines), lines: { create: lines } },
  });
}

/**
 * Issues a credit note for part or all of an invoice. GST is worked out from everything credited so far,
 * so several notes for one line add up to exactly the line's GST.
 */
export async function issueCreditNote(tx: Transaction, { order, invoice, reason, lines, refundId }: { order: FullOrder; invoice: Invoice; reason: string; lines: RefundLine[]; refundId: bigint | null }) {
  const [original, earlier] = await Promise.all([
    tx.invoiceLine.findMany({ where: { invoiceId: invoice.id } }),
    tx.creditNoteLine.findMany({ where: { creditNote: { invoiceId: invoice.id } } }),
  ]);
  const credited = lines.map(({ item, quantity, amountPaise }) => {
    const orderItemId = order.items.find(({ publicId }) => publicId === item)?.id ?? null;
    const row = original.find((candidate) => candidate.orderItemId === orderItemId)!;
    const { totalPaise: before, taxablePaise: taxableBefore } = add(earlier.filter((candidate) => candidate.orderItemId === orderItemId));
    if (before + amountPaise > row.totalPaise) throw new AppError("CONFLICT", "This is more than the invoice still holds for one of the products.");
    const tax = row.cgstPaise + row.sgstPaise + row.igstPaise;
    const taxUpTo = (amount: number) => 2 * Math.round((tax * amount) / row.totalPaise / 2);
    // Never more GST than the amount itself. The next note makes up for it.
    const taxPaise = Math.min(taxUpTo(before + amountPaise) - (before - taxableBefore), 2 * Math.floor(amountPaise / 2));
    const { description, hsnCode, taxRate } = row;
    return { orderItemId, description, hsnCode, taxRate, quantity, taxablePaise: amountPaise - taxPaise, ...splitTax(taxPaise, invoice.interState), totalPaise: amountPaise };
  });
  const issuedOn = indiaDate();
  return tx.creditNote.create({
    data: { number: await takeNumber(tx, "HC", issuedOn), invoiceId: invoice.id, orderId: order.id, refundId, issuedOn, reason, ...add(credited), lines: { create: credited } },
  });
}

