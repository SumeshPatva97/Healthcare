"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";
import { completionFrom } from "./inspection";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const note = (form: FormData) => textFrom(form, "note");

export const approveReturn = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/returns/{id}/approve", { ...path(form), body: { note: note(form), needsPickup: textFrom(form, "needsPickup") === "yes" } }), "Return approved.");
export const rejectReturn = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/returns/{id}/reject", { ...path(form), body: { note: note(form) } }), "Return rejected.");

export async function completeReturn(_state: FormState, form: FormData): Promise<FormState> {
  const { body, withNames } = completionFrom(form);
  return withNames(await save(form, () => api.POST("/v1/admin/returns/{id}/complete", { ...path(form), body }), "Return completed."));
}
