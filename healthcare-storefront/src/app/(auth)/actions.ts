"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function register(_state: FormState, form: FormData): Promise<FormState> {
  const body = {
    name: textFrom(form, "name"),
    email: textFrom(form, "email"),
    phone: textFrom(form, "phone").trim() || undefined,
    password: textFrom(form, "password"),
    // The API refuses anything but true and explains why.
    acceptTerms: (form.get("acceptTerms") === "on") as true,
    marketingEmail: form.get("marketingEmail") === "on",
  };
  const state = await submit(form, () => api.POST("/v1/store/auth/register", { body }), "");
  if (state.ok) redirect("/check-email");
  return state;
}

// These three finish on /login, the one place that decides whether a code is still needed.

export async function login(_state: FormState, form: FormData): Promise<FormState> {
  const body = { email: textFrom(form, "email"), password: textFrom(form, "password") };
  const state = await submit(form, () => api.POST("/v1/store/auth/login", { body }), "");
  if (state.ok) redirect("/login");
  return state;
}

export async function verifyEmail(_state: FormState, form: FormData): Promise<FormState> {
  const body = { token: textFrom(form, "token"), password: textFrom(form, "password") };
  const state = await submit(form, () => api.POST("/v1/store/auth/verify", { body }), "");
  if (state.ok) redirect("/login");
  return state;
}

export async function enterCode(_state: FormState, form: FormData): Promise<FormState> {
  const state = await submit(form, () => api.POST("/v1/store/auth/two-factor", { body: { code: textFrom(form, "code") } }), "");
  if (state.ok) redirect("/login");
  return state;
}

export async function forgotPassword(_state: FormState, form: FormData): Promise<FormState> {
  return submit(
    form,
    () => api.POST("/v1/store/auth/forgot-password", { body: { email: textFrom(form, "email") } }),
    "If this email has an account, a link is on its way. It works for one hour.",
  );
}

export async function resetPassword(_state: FormState, form: FormData): Promise<FormState> {
  const body = { token: textFrom(form, "token"), password: textFrom(form, "password") };
  const state = await submit(form, () => api.POST("/v1/store/auth/reset-password", { body }), "");
  if (state.ok) redirect("/login?changed=1");
  return state;
}

const LOGIN_COOKIE = /^(?:__Host-)?healtheasy_customer(?:_csrf)?$/;

export async function logout(): Promise<void> {
  await api.POST("/v1/store/auth/logout").catch(() => null);
  // The API removes the cookies only from a login that still works. Changing them also makes the browser forget the pages shown before.
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (LOGIN_COOKIE.test(name)) jar.set(name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: name.startsWith("__Host-") });
  redirect("/login");
}
