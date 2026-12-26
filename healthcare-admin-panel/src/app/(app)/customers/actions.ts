"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });

export const block = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/customers/{id}/block", { ...path(form), body: { reason: textFrom(form, "reason") } }), "Customer blocked.");
export const unblock = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/customers/{id}/unblock", path(form)), "Customer unblocked.");
