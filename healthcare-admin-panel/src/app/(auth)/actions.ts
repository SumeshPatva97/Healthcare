"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { encode } from "uqr";
import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import { pathForStage, type Session } from "@/lib/session";

const OWN_COOKIE = /^(?:__Host-)?healtheasy_staff(?:_csrf)?$/;

export async function logIn(_state: FormState, form: FormData): Promise<FormState> {
  let stage: Session["stage"] | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/auth/login", { body: { email: textFrom(form, "email"), password: textFrom(form, "password") } });
      stage = result.data?.stage;
      return result;
    },
    "",
  );
  if (stage) redirect(pathForStage(stage));
  return state;
}

export async function enterCode(_state: FormState, form: FormData): Promise<FormState> {
  const state = await submit(form, () => api.POST("/v1/admin/auth/two-factor", { body: { code: textFrom(form, "code") } }), "");
  if (state.ok) redirect("/");
  return state;
}

export async function logOut(): Promise<void> {
  await api.POST("/v1/admin/auth/logout").catch(() => null);
  // The API removes the cookies only from a login that still works. Changing them also makes the browser forget the pages shown before.
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (OWN_COOKIE.test(name)) jar.set(name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: name.startsWith("__Host-") });
  redirect("/login");
}

export async function askForReset(_state: FormState, form: FormData): Promise<FormState> {
  return submit(
    form,
    () => api.POST("/v1/admin/auth/forgot-password", { body: { email: textFrom(form, "email") } }),
    "If this email belongs to an active account, a reset link is on its way.",
  );
}

async function choosePassword(path: "/v1/admin/auth/reset-password" | "/v1/admin/auth/accept-invite", form: FormData): Promise<FormState> {
  const password = textFrom(form, "password");
  if (password !== textFrom(form, "passwordAgain")) return { message: "The passwords do not match.", fields: { passwordAgain: "Enter the same password again." } };
  const state = await submit(form, () => api.POST(path, { body: { token: textFrom(form, "token"), password } }), "");
  if (state.ok) redirect("/login?ready=1");
  // A damaged link has no field of its own to show the error at.
  return state.fields?.token ? { ...state, message: "This link is not complete. Open it again from the email." } : state;
}

export async function resetPassword(_state: FormState, form: FormData): Promise<FormState> {
  return choosePassword("/v1/admin/auth/reset-password", form);
}

export async function acceptInvite(_state: FormState, form: FormData): Promise<FormState> {
  return choosePassword("/v1/admin/auth/accept-invite", form);
}

export type SetupState = FormState & { secret?: string; qr?: { size: number; path: string }; recoveryCodes?: string[] };

export async function startTwoFactor(): Promise<SetupState> {
  const { data, response } = await api.POST("/v1/admin/auth/two-factor/setup");
  if (response.status === 401) redirect("/login");
  if (!data) return { message: "Two-factor setup could not start. Refresh the page and try again." };
  const { data: cells, size } = encode(data.uri, { border: 2 });
  const path = cells.flatMap((line, y) => line.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return { ok: true, secret: data.secret, qr: { size, path } };
}

export async function confirmTwoFactor(_state: SetupState, form: FormData): Promise<SetupState> {
  let recoveryCodes: string[] | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/auth/two-factor/confirm", { body: { code: textFrom(form, "code") } });
      recoveryCodes = result.data?.recoveryCodes;
      return result;
    },
    "Two-factor login is on.",
  );
  return { ...state, recoveryCodes };
}
