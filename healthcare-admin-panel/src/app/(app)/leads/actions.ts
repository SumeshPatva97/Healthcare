"use server";

import { redirect } from "next/navigation";
import { optionalFrom, submit, textFrom, timeFrom, typedValues, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import type { paths } from "@/lib/api/schema";
import { api } from "@/lib/api/server";

type Body<Path extends "/v1/admin/leads" | "/v1/admin/leads/{id}/status"> = paths[Path]["post"]["requestBody"]["content"]["application/json"];
const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const contact = (form: FormData) => ({ name: textFrom(form, "name"), email: optionalFrom(form, "email"), phone: optionalFrom(form, "phone"), company: optionalFrom(form, "company"), productId: optionalFrom(form, "productId") });

export async function addLead(_state: FormState, form: FormData): Promise<FormState> {
  let created = "";
  let known = false;
  const body = { ...contact(form), source: textFrom(form, "source") as Body<"/v1/admin/leads">["source"], note: optionalFrom(form, "note"), anyway: form.has("anyway") };
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/leads", { body });
      created = result.data?.id ?? "";
      known = result.response.status === 409;
      return result;
    },
    "Lead added.",
  );
  if (created) redirect(`/leads/${created}`);
  // Makes the form offer "Add it anyway".
  return known ? { ...state, values: { ...state.values, anyway: "no" } } : state;
}

export const editLead = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PATCH("/v1/admin/leads/{id}", { ...path(form), body: { ...contact(form), updatedAt: textFrom(form, "updatedAt") } }), "Details saved.");
export const addNote = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/leads/{id}/notes", { ...path(form), body: { body: textFrom(form, "body") } }), "Note saved.");
export const changeStatus = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/leads/{id}/status", { ...path(form), body: { status: textFrom(form, "status") as Body<"/v1/admin/leads/{id}/status">["status"], reason: optionalFrom(form, "reason") } }), "Status saved.");

export async function setReminder(_state: FormState, form: FormData): Promise<FormState> {
  const at = timeFrom(form, "at");
  if (!at) return { message: "Choose a date and time.", fields: { at: "Choose a date and time." }, values: typedValues(form) };
  return save(form, () => api.PUT("/v1/admin/leads/{id}/follow-up", { ...path(form), body: { at, note: optionalFrom(form, "note") } }), "Reminder saved.");
}
export const finishReminder = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/leads/{id}/follow-up/done", { ...path(form), body: { note: optionalFrom(form, "note") } }), "Reminder done.");

export const assignLead = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/leads/{id}/assign", { ...path(form), body: { employeeId: optionalFrom(form, "employeeId") } }), "Assignment saved.");
export const convertLead = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/leads/{id}/convert", { ...path(form), body: { customerId: optionalFrom(form, "customerId"), organisationId: optionalFrom(form, "organisationId") } }), "Lead converted.");

export async function deleteLead(_state: FormState, form: FormData): Promise<FormState> {
  const state = await save(form, () => api.DELETE("/v1/admin/leads/{id}", path(form)), "");
  if (!state.ok) return state;
  redirect("/leads");
}
