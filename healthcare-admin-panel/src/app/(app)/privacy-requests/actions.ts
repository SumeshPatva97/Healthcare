"use server";

import { textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

export async function closeRequest(_state: FormState, form: FormData): Promise<FormState> {
  return save(
    form,
    () =>
      api.PATCH("/v1/admin/privacy-requests/{id}", {
        params: { path: { id: textFrom(form, "id") } },
        body: { status: textFrom(form, "status") as "COMPLETED" | "REJECTED", resolution: textFrom(form, "resolution") },
      }),
    "Request closed.",
  );
}
