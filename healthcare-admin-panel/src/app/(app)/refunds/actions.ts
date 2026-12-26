"use server";

import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });

export const approveRefund = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/refunds/{id}/approve", { ...path(form), body: { note: optionalFrom(form, "note") } }), "Refund approved.");
export const rejectRefund = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/refunds/{id}/reject", { ...path(form), body: { note: textFrom(form, "note") } }), "Refund rejected.");
export const retryRefund = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/refunds/{id}/retry", path(form)), "The refund will be sent again.");
export const markPaid = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/refunds/{id}/paid", { ...path(form), body: { reference: textFrom(form, "reference") } }), "Refund marked as paid.");

/** Shown only after a click and never part of the page address or the page itself. */
export async function showDestination(_state: FormState, form: FormData): Promise<FormState> {
  let details = "";
  const state = await save(
    form,
    async () => {
      const result = await api.GET("/v1/admin/refunds/{id}/destination", path(form));
      const to = result.data;
      if (to) details = to.kind === "UPI" ? `UPI ID: ${to.upiId}` : `Name: ${to.name}, account number: ${to.accountNumber}, IFSC: ${to.ifsc}`;
      return result;
    },
    "",
  );
  return state.ok ? { ok: true, message: details } : state;
}
