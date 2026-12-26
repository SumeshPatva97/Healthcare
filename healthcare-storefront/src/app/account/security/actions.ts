"use server";

import { encode } from "uqr";
import { change } from "@/lib/api/change";
import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export type SetupState = FormState & { setup?: { secret: string; qr: { path: string; size: number } } };
export type CodesState = FormState & { recoveryCodes?: string[] };

/** One square for each dark module, drawn as a single shape. */
function qrPath(text: string) {
  const { data, size } = encode(text, { border: 2 });
  return { size, path: data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("") };
}

export async function startTwoFactor(_state: SetupState, form: FormData): Promise<SetupState> {
  let setup: SetupState["setup"];
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/account/two-factor", { body: { password: textFrom(form, "password") } });
      if (result.data) setup = { secret: result.data.secret, qr: qrPath(result.data.uri) };
      return result;
    },
    "",
  );
  return { ...state, setup };
}

export async function confirmTwoFactor(_state: CodesState, form: FormData): Promise<CodesState> {
  let recoveryCodes: string[] | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/account/two-factor/confirm", { body: { code: textFrom(form, "code") } });
      recoveryCodes = result.data?.recoveryCodes;
      return result;
    },
    "Two-factor login is on.",
  );
  return { ...state, recoveryCodes };
}

export async function turnOffTwoFactor(_state: FormState, form: FormData): Promise<FormState> {
  const body = { password: textFrom(form, "password"), code: textFrom(form, "code") };
  return change(form, () => api.DELETE("/v1/store/account/two-factor", { body }), "Two-factor login is off.");
}

export async function endSession(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/account/sessions/{id}", { params: { path: { id } } }), "Logged out.");
}

export async function endOtherSessions(_state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/account/sessions"), "Other devices have been logged out.");
}
