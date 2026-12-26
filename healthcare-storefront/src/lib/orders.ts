import type { Tone } from "@/components/ui/badge";
import type { components } from "./api/schema";

type Schemas = components["schemas"];
export type StoreOrder = Schemas["StoreOrder"];
export type StoreReturn = Schemas["StoreReturn"];
export type PaymentMethod = StoreOrder["paymentMethod"];

const query = (key?: string | null) => (key ? `?key=${encodeURIComponent(key)}` : "");
/** A guest opens an order with the key from their link. Customers find it in their account. */
export const orderPath = (id: string, key?: string | null) => (key ? `/orders/${id}${query(key)}` : `/account/orders/${id}`);
/** Pages that customers and guests share. */
export const orderPage = (id: string, page: string, key?: string | null) => `/orders/${id}/${page}${query(key)}`;
export const returnPath = (id: string, key?: string | null) => (key ? orderPage(id, "return", key) : `/account/orders/${id}/return`);

export const PAYMENT_METHODS: Record<PaymentMethod, { label: string; about: string }> = {
  ONLINE: { label: "Pay online", about: "UPI, card, net banking or wallet." },
  COD: { label: "Cash on delivery", about: "We send a 6-digit code to your mobile number to confirm the order." },
  BANK_TRANSFER: { label: "Bank transfer", about: "You see our bank details after ordering. We send the products once the money has arrived." },
};

type State = { label: string; tone: Tone; meaning: string };
const WAITING: Record<PaymentMethod, State> = {
  ONLINE: { label: "Waiting for payment", tone: "warning", meaning: "We are holding your products. The order is confirmed when your payment arrives." },
  COD: { label: "Waiting for your code", tone: "warning", meaning: "We are holding your products. Enter the code we sent you to confirm the order." },
  BANK_TRANSFER: { label: "Waiting for your transfer", tone: "warning", meaning: "We are holding your products. Send the money to our bank account, then give us the reference." },
};
const STATES: Record<Exclude<StoreOrder["status"], "PENDING">, State> = {
  CONFIRMED: { label: "Confirmed", tone: "success", meaning: "We are getting your order ready. We usually send it within 2 working days." },
  DISPATCHED: { label: "On its way", tone: "success", meaning: "The courier has your order." },
  DELIVERED: { label: "Delivered", tone: "success", meaning: "The courier has delivered your order." },
  UNDELIVERED: { label: "Not delivered", tone: "danger", meaning: "The courier could not deliver your order and brought it back to us. If you have paid, we return the money." },
  CANCELLED: { label: "Cancelled", tone: "danger", meaning: "This order was cancelled. Nothing will be sent." },
  EXPIRED: { label: "Closed", tone: "danger", meaning: "The order was not paid or confirmed in time, so we closed it. If you did pay, we will either send your order or return the money." },
};

/** Where an order stands, in words. */
export function orderState({ status, paymentMethod, transfers = [] }: Pick<StoreOrder, "status" | "paymentMethod"> & Partial<Pick<StoreOrder, "transfers">>): State {
  if (status !== "PENDING") return STATES[status];
  if (transfers.some((transfer) => transfer.status === "SUBMITTED")) return { label: "Checking your transfer", tone: "neutral", meaning: "We have your reference. The order is confirmed when the money has arrived in our bank account." };
  return WAITING[paymentMethod];
}

type Step = { label: string; at: string | null; state: "done" | "next" };
/** The steps of an order so far, and those to come unless it has ended. */
export function orderSteps(order: Pick<StoreOrder, "status" | "createdAt" | "confirmedAt" | "dispatchedAt" | "deliveredAt">): Step[] {
  const all: [string, string | null][] = [["Ordered", order.createdAt], ["Confirmed", order.confirmedAt], ["Sent", order.dispatchedAt], ["Delivered", order.deliveredAt]];
  const ended = order.status === "CANCELLED" || order.status === "EXPIRED" || order.status === "UNDELIVERED";
  const steps = all.filter(([, at]) => at || !ended).map(([label, at]): Step => ({ label, at, state: at ? "done" : "next" }));
  return ended ? [...steps, { label: STATES[order.status as "CANCELLED"].label, at: null, state: "done" }] : steps;
}

/** How long is left, rounded down, or null when the time is up. */
export function timeLeft(until: string, now = Date.now()): string | null {
  const minutes = Math.floor((Date.parse(until) - now) / 60_000);
  if (minutes < 1) return null;
  const [amount, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 48 * 60 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

export const REFUND_STATUS: Record<StoreOrder["refunds"][number]["status"], { label: string; tone: Tone }> = {
  REQUESTED: { label: "Being checked", tone: "neutral" },
  APPROVED: { label: "Being sent", tone: "neutral" },
  COMPLETED: { label: "Sent", tone: "success" },
  REJECTED: { label: "Not approved", tone: "danger" },
};

export const TRANSFER_STATUS: Record<StoreOrder["transfers"][number]["status"], { label: string; tone: Tone }> = {
  SUBMITTED: { label: "Being checked", tone: "neutral" },
  CONFIRMED: { label: "Received", tone: "success" },
  REJECTED: { label: "Not accepted", tone: "danger" },
};

export const SHIPMENT_STATUS: Record<StoreOrder["shipments"][number]["status"], string> = {
  BOOKED: "Booked with the courier",
  IN_TRANSIT: "On its way",
  OUT_FOR_DELIVERY: "Out for delivery today",
  DELIVERED: "Delivered",
  RETURNED: "Brought back to us",
};

export const RETURN_STATUS: Record<StoreReturn["status"], { label: string; tone: Tone }> = {
  REQUESTED: { label: "Being checked", tone: "neutral" },
  APPROVED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Not accepted", tone: "danger" },
  COMPLETED: { label: "Finished", tone: "success" },
};
