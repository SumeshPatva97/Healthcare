"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ path: { id: textFrom(form, "id") } });

export async function approveReview(_state: FormState, form: FormData): Promise<FormState> {
  return save(form, () => api.POST("/v1/admin/reviews/{id}/approve", { params: path(form), body: { updatedAt: textFrom(form, "updatedAt") } }), "Review published.");
}

export async function rejectReview(_state: FormState, form: FormData): Promise<FormState> {
  return save(form, () => api.POST("/v1/admin/reviews/{id}/reject", { params: path(form), body: { updatedAt: textFrom(form, "updatedAt"), note: textFrom(form, "note") } }), "Review rejected.");
}
