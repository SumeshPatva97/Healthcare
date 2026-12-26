"use server";

import { optionalFrom, paiseFrom, textFrom, typedValues, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const reason = (form: FormData) => ({ reason: textFrom(form, "reason") });

export const assignOrder = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
export const addNote = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/notes", { ...path(form), body: { body: textFrom(form, "body") } }), "Note added.");
export const clearAttention = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/attention", path(form)), "Notice cleared.");
export const cancelOrder = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/cancel", { ...path(form), body: reason(form) }), "Order cancelled.");
export const reallocate = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/reallocate", path(form)), "Batches chosen again.");

export const bookCourier = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/dispatch", { ...path(form), body: { courier: true } }), "Courier booked and order dispatched.");
export const dispatchByHand = async (_state: FormState, form: FormData): Promise<FormState> => {
  const body = { courier: false as const, courierName: textFrom(form, "courierName"), trackingNumber: textFrom(form, "trackingNumber"), trackingUrl: optionalFrom(form, "trackingUrl") };
  return save(form, () => api.POST("/v1/admin/orders/{id}/dispatch", { ...path(form), body }), "Order dispatched.");
};
export const markDelivered = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/delivered", path(form)), "Order marked as delivered.");

const ids = (form: FormData, prefix: string) => [...form.keys()].flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []));
/** The API names a wrong row by its place in the list, the form by its item. */
const onItems = (state: FormState, itemIds: string[]): FormState => ({
  ...state,
  fields: state.fields && Object.fromEntries(Object.entries(state.fields).map(([name, text]) => [name.replace(/^items\.(\d+)\.(\w+)$/, (_all, index: string, key: string) => `${key}.${itemIds[Number(index)]}`), text])),
});

export async function markUndelivered(_state: FormState, form: FormData): Promise<FormState> {
  const itemIds = ids(form, "sellable.");
  const items = itemIds.map((itemId) => ({ itemId, sellable: Number(textFrom(form, `sellable.${itemId}`) || NaN), discarded: Number(textFrom(form, `discarded.${itemId}`) || NaN) }));
  return onItems(await save(form, () => api.POST("/v1/admin/orders/{id}/undelivered", { ...path(form), body: { items } }), "Return to the warehouse saved."), itemIds);
}

export async function refundItems(_state: FormState, form: FormData): Promise<FormState> {
  const items = ids(form, "quantity.").map((itemId) => ({ itemId, quantity: Number(textFrom(form, `quantity.${itemId}`)) })).filter(({ quantity }) => quantity !== 0);
  const shipping = textFrom(form, "shipping") === "yes";
  if (!items.length && !shipping) return { message: "Choose at least one item or the delivery charge.", values: typedValues(form) };
  const state = await save(form, () => api.POST("/v1/admin/orders/{id}/refunds", { ...path(form), body: { ...reason(form), items, shipping } }), "Refund started.");
  return onItems(state, items.map(({ itemId }) => itemId));
}
export const refundAmount = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/refunds", { ...path(form), body: { ...reason(form), amountPaise: paiseFrom(form, "amountPaise") } }), "Refund started.");
