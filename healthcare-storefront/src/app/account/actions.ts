"use server";

import { change } from "@/lib/api/change";
import { optionalFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import type { Address } from "@/lib/labels";

export async function saveProfile(_state: FormState, form: FormData): Promise<FormState> {
  const body = { name: textFrom(form, "name"), phone: optionalFrom(form, "phone") };
  return change(form, () => api.PATCH("/v1/store/account", { body }), "Saved.");
}

export async function sendPhoneCode(_state: FormState, form: FormData): Promise<FormState> {
  return submit(form, () => api.POST("/v1/store/account/phone/send-code"), "Code sent. It works for 10 minutes.");
}

export async function verifyPhone(_state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/account/phone/verify", { body: { code: textFrom(form, "code") } }), "Verified.");
}

export async function changeEmail(_state: FormState, form: FormData): Promise<FormState> {
  const body = { newEmail: textFrom(form, "newEmail"), currentPassword: textFrom(form, "currentPassword"), code: textFrom(form, "code") || undefined };
  return submit(form, () => api.POST("/v1/store/account/email", { body }), "Check the inbox of your new email. If the address can be used, a link is on its way. It works for 24 hours.");
}

export async function changePassword(_state: FormState, form: FormData): Promise<FormState> {
  const body = { currentPassword: textFrom(form, "currentPassword"), newPassword: textFrom(form, "newPassword") };
  return submit(form, () => api.POST("/v1/store/account/password", { body }), "Password changed. Other devices have been logged out.");
}

const addressFrom = (form: FormData) => ({
  name: textFrom(form, "name"),
  phone: textFrom(form, "phone"),
  line1: textFrom(form, "line1"),
  line2: optionalFrom(form, "line2"),
  city: textFrom(form, "city"),
  stateCode: textFrom(form, "stateCode") as Address["stateCode"],
  pincode: textFrom(form, "pincode"),
  isDefault: form.get("isDefault") === "on",
});

export async function addAddress(_state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/account/addresses", { body: addressFrom(form) }), "Address saved.");
}

export async function updateAddress(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.PATCH("/v1/store/account/addresses/{id}", { params: { path: { id } }, body: addressFrom(form) }), "Address saved.");
}

export async function removeAddress(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/account/addresses/{id}", { params: { path: { id } } }), "Address removed.");
}
