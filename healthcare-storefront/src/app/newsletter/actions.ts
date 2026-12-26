"use server";

import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function signUp(_state: FormState, form: FormData): Promise<FormState> {
  if (form.get("consent") !== "on") return { message: "Tick the box to agree.", fields: { consent: "Tick the box to agree." } };
  return submit(form, () => api.POST("/v1/store/newsletter", { body: { email: textFrom(form, "email"), consent: true } }), "Check your email and open the link to confirm.");
}

const token = (form: FormData) => ({ body: { token: textFrom(form, "token") } });
export const confirmNewsletter = async (_state: FormState, form: FormData): Promise<FormState> => submit(form, () => api.POST("/v1/store/newsletter/confirm", token(form)), "You are signed up.");
export const stopNewsletter = async (_state: FormState, form: FormData): Promise<FormState> => submit(form, () => api.POST("/v1/store/newsletter/unsubscribe", token(form)), "You will not receive the newsletter any more.");
