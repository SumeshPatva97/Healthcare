"use server";

import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function checkDelivery(_state: FormState, form: FormData): Promise<FormState> {
  const pincode = textFrom(form, "pincode").trim();
  let answer = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.GET("/v1/store/delivery-check", { params: { query: { pincode } } });
      const { status, minDays, maxDays } = result.data ?? {};
      if (status === "DELIVERABLE") answer = `We deliver to ${pincode}, usually in ${minDays} to ${maxDays} days.`;
      if (status === "UNKNOWN") answer = "We could not check this PIN code right now. Please try again later.";
      return result;
    },
    "",
  );
  if (!state.ok) return state;
  return answer ? { ok: true, message: answer } : { message: `Sorry, we do not deliver to ${pincode} yet.` };
}
