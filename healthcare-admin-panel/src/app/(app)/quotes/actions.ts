"use server";

import { optionalFrom, optionalPaiseFrom, numberFrom, paiseFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const updatedAt = (form: FormData) => textFrom(form, "updatedAt");

export async function saveQuote(_state: FormState, form: FormData): Promise<FormState> {
  const ids = [...form.keys()].flatMap((name) => (name.startsWith("unitPricePaise.") ? [name.slice("unitPricePaise.".length)] : []));
  const body = {
    updatedAt: updatedAt(form),
    items: ids.map((id) => ({ id, unitPricePaise: paiseFrom(form, `unitPricePaise.${id}`), quantity: numberFrom(form, `quantity.${id}`) })),
    shippingPaise: optionalPaiseFrom(form, "shippingPaise"),
    validUntil: optionalFrom(form, "validUntil"),
    staffNote: textFrom(form, "staffNote"),
  };
  const state = await save(form, () => api.PATCH("/v1/admin/quotes/{id}", { ...path(form), body }), "Quote saved.");
  // The API names a wrong row by its place in the list, the form by its product.
  const fields = state.fields && Object.fromEntries(Object.entries(state.fields).map(([name, text]) => [name.replace(/^items\.(\d+)\.(\w+)$/, (_all, index: string, key: string) => `${key}.${ids[Number(index)]}`), text]));
  return { ...state, fields };
}

export async function sendQuote(_state: FormState, form: FormData): Promise<FormState> {
  const state = await save(form, () => api.POST("/v1/admin/quotes/{id}/send", { ...path(form), body: { updatedAt: updatedAt(form) } }), "Quote sent.");
  // What is missing belongs to the other form, so it is said here in words.
  return state.fields && !state.needsCode ? { message: Object.values(state.fields).join(" ") } : state;
}

export const declineQuote = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/quotes/{id}/decline", { ...path(form), body: { reason: textFrom(form, "reason") } }), "Quote declined.");
export const assignQuote = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/quotes/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
