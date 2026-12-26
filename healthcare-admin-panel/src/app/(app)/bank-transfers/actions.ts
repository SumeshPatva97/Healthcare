"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });

/** For money that arrived without a reference from the buyer. The ID is the order's. */
export const addTransfer = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/orders/{id}/bank-transfers", { ...path(form), body: { reference: textFrom(form, "reference") } }), "Payment confirmed.");
export const confirmTransfer = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/bank-transfers/{id}/confirm", path(form)), "Payment confirmed.");
export const rejectTransfer = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/bank-transfers/{id}/reject", { ...path(form), body: { note: textFrom(form, "note") } }), "Bank transfer rejected.");
