"use server";

import { redirect } from "next/navigation";
import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function confirmEmail(_state: FormState, form: FormData): Promise<FormState> {
  const body = { token: textFrom(form, "token"), password: textFrom(form, "password") };
  const state = await submit(form, () => api.POST("/v1/store/account/email/confirm", { body }), "");
  // Login decides whether a two-factor code is still needed.
  if (state.ok) redirect("/login");
  return state;
}
