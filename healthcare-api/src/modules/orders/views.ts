import { dateTime, orNull, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { AddressKind, type Prisma } from "../../generated/prisma/client.js";
import { postalAddressView } from "../customers/address.js";
import type { STATE_CODES } from "../organisations/gstin.js";

export const orderStatus = z.enum(["PENDING", "CONFIRMED", "DISPATCHED", "DELIVERED", "UNDELIVERED", "CANCELLED", "EXPIRED"]);
export const paymentMethod = z.enum(["ONLINE", "COD", "BANK_TRANSFER"]);

export const orderItemView = z
  .object({
    id: publicId,
    product: z.object({ name: z.string(), slug: z.string() }),
    name: z.string(),
    sku: z.string(),
    hsnCode: z.string(),
    quantity: z.number(),
    unitPricePaise: z.number(),
    couponPaise: z.number(),
    taxRate: z.number(),
    taxablePaise: z.number(),
    taxPaise: z.number(),
    /** With GST, after the coupon. */
    totalPaise: z.number(),
  })
  .openapi("OrderItem");

const shipmentView = z
  .object({
    courierName: z.string(),
    trackingNumber: z.string(),
    trackingUrl: z.string().nullable(),
    status: z.enum(["BOOKED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "RETURNED"]),
    events: z.array(z.object({ status: z.string(), place: z.string().nullable(), occurredAt: dateTime })),
  })
  .openapi("Shipment");

export const orderTotals = {
  taxIncluded: z.boolean(),
  subtotalPaise: z.number(),
  couponCode: z.string().nullable(),
  couponPaise: z.number(),
  shippingPaise: z.number(),
  taxPaise: z.number(),
  totalPaise: z.number(),
};

/** What buyers and staff both see. */
export const orderFields = {
  id: publicId,
  number: z.string(),
  status: orderStatus,
  createdAt: dateTime,
  paymentMethod,
  paid: z.boolean(),
  refundedPaise: z.number(),
  email: z.string(),
  phone: z.string(),
  gstin: z.string().nullable(),
  businessName: z.string().nullable(),
  ...orderTotals,
  buyerNote: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** While PENDING: when the held stock is given up. */
  reservedUntil: dateTime.nullable(),
  confirmedAt: dateTime.nullable(),
  dispatchedAt: dateTime.nullable(),
  deliveredAt: dateTime.nullable(),
  items: z.array(orderItemView),
  shipping: postalAddressView,
  billing: postalAddressView,
  shipments: z.array(shipmentView),
  /** Set from dispatch on. */
  invoice: orNull(z.object({ id: publicId, number: z.string() })),
  creditNotes: z.array(z.object({ id: publicId, number: z.string(), totalPaise: z.number() })),
};

export const orderInclude = {
  items: { include: { variant: { select: { product: { select: { slug: true } } } } }, orderBy: { id: "asc" } },
  addresses: true,
  payment: true,
  invoice: true,
  creditNotes: { orderBy: { id: "asc" } },
  shipments: { include: { events: { orderBy: [{ occurredAt: "desc" }, { id: "desc" }] } }, orderBy: { id: "desc" } },
  refunds: { orderBy: { id: "asc" } },
} satisfies Prisma.OrderInclude;
export type FullOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const iso = (date: Date | null) => date?.toISOString() ?? null;
export function addressOf(order: { addresses: FullOrder["addresses"] }, kind: AddressKind) {
  const { name, phone, line1, line2, city, stateCode, pincode } = order.addresses.find((row) => row.kind === kind)!;
  return { name, phone, line1, line2, city, pincode, stateCode: stateCode as (typeof STATE_CODES)[number] };
}

export const showOrder = (order: FullOrder) => ({
  ...order,
  id: order.publicId,
  createdAt: order.createdAt.toISOString(),
  paid: order.payment?.status === "PAID",
  refundedPaise: order.payment?.refundedPaise ?? 0,
  reservedUntil: order.status === "PENDING" ? iso(order.reservedUntil) : null,
  confirmedAt: iso(order.confirmedAt),
  dispatchedAt: iso(order.dispatchedAt),
  deliveredAt: iso(order.deliveredAt),
  items: order.items.map((item) => ({ ...item, id: item.publicId, product: { name: item.productName, slug: item.variant.product.slug }, name: item.variantName })),
  shipping: addressOf(order, AddressKind.SHIPPING),
  billing: addressOf(order, AddressKind.BILLING),
  shipments: order.shipments.map((row) => ({ ...row, events: row.events.map((event) => ({ ...event, occurredAt: event.occurredAt.toISOString() })) })),
  invoice: order.invoice && { id: order.invoice.publicId, number: order.invoice.number },
  creditNotes: order.creditNotes.map((note) => ({ ...note, id: note.publicId })),
});
