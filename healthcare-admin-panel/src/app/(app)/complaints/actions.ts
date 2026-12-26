"use server";

import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const text = (form: FormData) => textFrom(form, "body");

export const answer = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/grievances/{id}/messages", { ...path(form), body: { body: text(form), internal: false } }), "Answer sent.");
export const addNote = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/grievances/{id}/messages", { ...path(form), body: { body: text(form), internal: true } }), "Note saved.");
export const settle = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/grievances/{id}/resolve", { ...path(form), body: { body: text(form) } }), "Complaint settled.");
export const assignComplaint = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/grievances/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
