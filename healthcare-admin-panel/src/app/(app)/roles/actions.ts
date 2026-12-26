"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/server";
import type { RoleKey } from "@/lib/labels";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "role") as RoleKey } } });

export async function savePermissions(_state: FormState, form: FormData): Promise<FormState> {
  const permissions = form.getAll("permissions") as components["schemas"]["Role"]["permissions"];
  return save(form, () => api.PUT("/v1/admin/roles/{id}/permissions", { ...path(form), body: { permissions } }), "Permissions saved.");
}

export async function setTwoFactorPolicy(_state: FormState, form: FormData): Promise<FormState> {
  const required = textFrom(form, "required") === "true";
  return save(form, () => api.PUT("/v1/admin/roles/{id}/two-factor-policy", { ...path(form), body: { required } }), "Two-factor rule saved.");
}
