"use server";

import { redirect } from "next/navigation";
import { change } from "@/lib/api/change";
import { optionalFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import type { Complaint } from "./labels";

export async function sendComplaint(_state: FormState, form: FormData): Promise<FormState> {
  const body = {
    category: textFrom(form, "category") as Complaint["category"],
    subject: textFrom(form, "subject"),
    message: textFrom(form, "message"),
    name: textFrom(form, "name"),
    email: textFrom(form, "email"),
    phone: optionalFrom(form, "phone"),
    orderNumber: optionalFrom(form, "orderNumber"),
    website: textFrom(form, "website"),
  };
  let sent: { id: string; key: string | null } | undefined;
  const state = await submit(form, async () => {
    const result = await api.POST("/v1/store/grievances", { body });
    sent = result.data;
    return result;
  }, "");
  if (!state.ok || !sent) return state;
  const { id, key } = sent;
  redirect(key ? `/complaints/${id}?key=${encodeURIComponent(key)}&sent=yes` : `/account/complaints/${id}?sent=yes`);
}

export async function replyToComplaint(_state: FormState, form: FormData): Promise<FormState> {
  const params = { path: { id: textFrom(form, "id") }, query: { key: optionalFrom(form, "key") ?? undefined } };
  return change(form, () => api.POST("/v1/store/grievances/{id}/messages", { params, body: { message: textFrom(form, "message") } }), "Reply sent.");
}
