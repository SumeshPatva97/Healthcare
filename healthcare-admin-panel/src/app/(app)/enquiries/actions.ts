"use server";

import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });

export const setAnswered = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PATCH("/v1/admin/enquiries/{id}", { ...path(form), body: { answered: textFrom(form, "answered") === "yes" } }), "Saved.");
export const assignEnquiry = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/enquiries/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
