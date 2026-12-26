import type { IncomingHttpHeaders } from "node:http";
import { safeEqual, type Keys } from "./crypto.js";

export type DeliveryEstimate = { deliverable: false } | { deliverable: true; minDays: number; maxDays: number };
export type CourierStatus = "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "RETURNED";
export type CourierMessage = { eventId: string; shipmentId: string; status: CourierStatus; place: string | null; occurredAt: Date };
export type Parcel = {
  /** Our order number. */
  reference: string;
  weightGrams: number;
  valuePaise: number;
  /** Cash the courier must collect. Zero when the order is paid. */
  collectPaise: number;
  to: { name: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };
};
export type Booking = { id: string; courierName: string; trackingNumber: string; trackingUrl: string | null };

/** The delivery company. The Shiprocket adapter arrives with the account; this one is the test adapter. */
export type Courier = {
  name: string;
  estimate(pincode: string): Promise<DeliveryEstimate>;
  /** Safe to repeat: the same `reference` returns the same booking until it is cancelled. */
  book(parcel: Parcel): Promise<Booking>;
  cancel(shipmentId: string): Promise<void>;
  /** Returns null when the message does not come from the courier. */
  readMessage(headers: IncomingHttpHeaders, body: Buffer): CourierMessage | null;
};

export const signLocalCourierMessage = (keys: Keys, body: Buffer) => keys.sign("local-courier-message", body.toString("base64"));

/** Delivers everywhere except to army post offices, whose PIN codes start with 9, and faster to big cities. */
export const createLocalCourier = (keys: Keys): Courier => ({
  name: "local",
  async estimate(pincode) {
    if (pincode.startsWith("9")) return { deliverable: false };
    return /^(?:110|400|411|500|560|600|700)/.test(pincode) ? { deliverable: true, minDays: 2, maxDays: 3 } : { deliverable: true, minDays: 4, maxDays: 7 };
  },
  book: async ({ reference }) => ({ id: `local_${reference}`, courierName: "Test courier", trackingNumber: `TEST-${reference}`, trackingUrl: null }),
  cancel: async () => {},
  readMessage(headers, body) {
    if (!safeEqual(String(headers["x-local-signature"] ?? ""), signLocalCourierMessage(keys, body))) return null;
    const message = JSON.parse(body.toString("utf8")) as Omit<CourierMessage, "occurredAt"> & { occurredAt: string };
    return { ...message, occurredAt: new Date(message.occurredAt) };
  },
});
