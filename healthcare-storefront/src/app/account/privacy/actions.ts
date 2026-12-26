"use server";

import { change } from "@/lib/api/change";
import { textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import type { PrivacyRequest } from "@/lib/labels";

export async function saveConsents(_state: FormState, form: FormData): Promise<FormState> {
  const body = { marketingEmail: form.get("marketingEmail") === "on", marketingSms: form.get("marketingSms") === "on" };
  return change(form, () => api.PUT("/v1/store/account/consents", { body }), "Your choices are saved.");
}

export async function askAboutData(_state: FormState, form: FormData): Promise<FormState> {
  const body = { type: textFrom(form, "type") as PrivacyRequest["type"], details: textFrom(form, "details").trim() || undefined };
  return change(form, () => api.POST("/v1/store/privacy-requests", { body }), "Request sent.");
}
