"use server";

import { redirect } from "next/navigation";
import { change, leaveFor } from "@/lib/api/change";
import { optionalFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { destinationFrom } from "@/lib/api/form-parts";
import { api } from "@/lib/api/server";
import { orderPath } from "@/lib/orders";

/** An order, and the key from a guest's link to it. */
type Holder = { id: string; key?: string };
const at = ({ id, key }: Holder) => ({ params: { path: { id }, query: { key } } });

export async function findOrder(_state: FormState, form: FormData): Promise<FormState> {
  const body = { number: textFrom(form, "number"), email: textFrom(form, "email") };
  return submit(form, () => api.POST("/v1/store/orders/find", { body }), "If these details belong to an order, a link to it is on its way to your email.");
}

export async function sendCode(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  return submit(form, () => api.POST("/v1/store/orders/{id}/send-code", at(holder)), "A new code is on its way. It works for 10 minutes.");
}

export async function confirmCode(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/orders/{id}/confirm-cod", { ...at(holder), body: { code: textFrom(form, "code") } }), "Your order is confirmed.");
}

export async function sendTransfer(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/orders/{id}/bank-transfer", { ...at(holder), body: { reference: textFrom(form, "reference") } }), "Thank you. We will check that the money has arrived.");
}

export async function cancelOrder(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/orders/{id}/cancel", { ...at(holder), body: { reason: optionalFrom(form, "reason") } }), "Your order is cancelled.");
}

export async function sendRefundDetails(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/orders/{id}/refund-details", { ...at(holder), body: { destination: destinationFrom(form) } }), "Thank you. We will send the money there.");
}

export async function orderAgain(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  const state = await submit(form, () => api.POST("/v1/store/orders/{id}/reorder", at(holder)), "");
  if (state.ok) leaveFor("/cart");
  return state;
}

/** Only the test provider has this. A real one takes the payment in its own window. */
export async function payForTest(holder: Holder, providerOrderId: string, _state: FormState, form: FormData): Promise<FormState> {
  const state = await submit(form, () => api.POST("/v1/store/test-payments/{providerOrderId}", { params: { path: { providerOrderId } } }), "");
  if (state.ok) redirect(orderPath(holder.id, holder.key));
  return state;
}
