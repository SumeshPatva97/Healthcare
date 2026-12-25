"use server";

import { redirect } from "next/navigation";
import { optionalFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";
import type { components } from "@/lib/api/schema";
import type { RoleKey } from "@/lib/labels";

// The API checks every value again, so an unexpected role or module is refused there.
type Employee = components["schemas"]["Employee"];
const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });

export async function invite(_state: FormState, form: FormData): Promise<FormState> {
  let id: string | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/employees", {
        body: {
          name: textFrom(form, "name"),
          email: textFrom(form, "email"),
          phone: optionalFrom(form, "phone"),
          role: textFrom(form, "role") as RoleKey,
          managerId: optionalFrom(form, "managerId"),
        },
      });
      id = result.data?.id;
      return result;
    },
    "",
  );
  if (id) redirect(`/employees/${id}`);
  return state;
}

export const updateDetails = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () =>
      api.PATCH("/v1/admin/employees/{id}", {
        ...path(form),
        body: { name: textFrom(form, "name"), phone: optionalFrom(form, "phone"), managerId: optionalFrom(form, "managerId") },
      }),
    "Details saved.",
  );

export const changeRole = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PUT("/v1/admin/employees/{id}/role", { ...path(form), body: { role: textFrom(form, "role") as RoleKey } }), "Role changed.");

export const changeModules = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () => api.PUT("/v1/admin/employees/{id}/modules", { ...path(form), body: { modules: form.getAll("modules") as Employee["modules"] } }),
    "Modules saved. They apply at once.",
  );

export const resendInvite = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/employees/{id}/resend-invite", path(form)), "A new invitation is on its way. The earlier link no longer works.");

export const disable = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/employees/{id}/disable", path(form)), "Account disabled. Every session has ended.");

export const enable = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/employees/{id}/enable", path(form)), "Account enabled.");

export const resetTwoFactor = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () => api.POST("/v1/admin/employees/{id}/reset-two-factor", { ...path(form), body: { reason: textFrom(form, "reason") } }),
    "Two-factor login removed. Every session has ended.",
  );
