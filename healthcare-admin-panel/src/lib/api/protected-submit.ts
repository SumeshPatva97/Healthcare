import "server-only";
import { revalidatePath } from "next/cache";
import { submit, textFrom, typedValues, type FormState } from "./form";
import { api } from "./server";

/** Saves a change and shows the new data. If the form carries a 2FA code, the code is confirmed first. */
export async function save(form: FormData, call: Parameters<typeof submit>[1], success: string): Promise<FormState> {
  const code = textFrom(form, "twoFactorCode");
  if (code) {
    const confirmed = await submit(form, () => api.POST("/v1/admin/auth/two-factor", { body: { code } }), "");
    if (!confirmed.ok) {
      const problem = confirmed.fields?.code ?? confirmed.message ?? "That code is not correct.";
      return { needsCode: true, message: "Nothing was saved yet.", values: typedValues(form), fields: { twoFactorCode: problem } };
    }
  }
  const state = await submit(form, call, success);
  if (state.ok) revalidatePath("/", "layout");
  return state;
}
