"use server";

import { redirect } from "next/navigation";
import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import type { paths } from "@/lib/api/schema";
import { api } from "@/lib/api/server";

type Params = paths["/v1/admin/message-templates/{key}/{channel}"]["put"]["parameters"]["path"];
const path = (form: FormData) => ({ params: { path: { key: textFrom(form, "key"), channel: textFrom(form, "channel") } as Params } });

export async function saveText(_state: FormState, form: FormData): Promise<FormState> {
  // Browsers send line breaks as two characters, which would count twice in an SMS.
  const body = { subject: optionalFrom(form, "subject"), body: textFrom(form, "body").replaceAll("\r\n", "\n"), enabled: textFrom(form, "enabled") === "yes", dltTemplateId: optionalFrom(form, "dltTemplateId") };
  return save(form, () => api.PUT("/v1/admin/message-templates/{key}/{channel}", { ...path(form), body }), "Saved. New messages use this text.");
}

export async function resetText(_state: FormState, form: FormData): Promise<FormState> {
  const state = await save(form, () => api.DELETE("/v1/admin/message-templates/{key}/{channel}", path(form)), "");
  if (!state.ok) return state;
  redirect("/messages");
}

export const retryMessage = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/messages/{id}/retry", { params: { path: { id: textFrom(form, "id") } } }), "It will be sent again within a minute.");
