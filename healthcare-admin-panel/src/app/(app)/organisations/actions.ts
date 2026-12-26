"use server";

import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const note = (form: FormData) => textFrom(form, "note").trim();

export const approve = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/approve", { ...path(form), body: { version: textFrom(form, "version"), note: note(form) || undefined } }), "Business approved.");

export const reject = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/reject", { ...path(form), body: { note: note(form) } }), "Application rejected.");

export const suspend = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/suspend", { ...path(form), body: { note: note(form) } }), "Business suspended.");

export const close = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/close", { ...path(form), body: { note: note(form) } }), "Business closed.");

export const requestInformation = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/request-information", { ...path(form), body: { note: note(form) } }), "Request sent.");

export const assign = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/organisations/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
