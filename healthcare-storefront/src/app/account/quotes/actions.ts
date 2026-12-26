"use server";

import { redirect } from "next/navigation";
import { change } from "@/lib/api/change";
import { optionalFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { addressFrom } from "@/lib/api/form-parts";
import { api } from "@/lib/api/server";
import { orderPage, orderPath } from "@/lib/orders";

export async function acceptQuote(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const body = {
    // A quote becomes one order, so its own ID also marks a repeated click.
    idempotencyKey: id,
    billing: form.get("billingSame") === "on" ? null : addressFrom(form, "billing"),
    paymentMethod: textFrom(form, "paymentMethod") as "ONLINE" | "BANK_TRANSFER",
    expectedTotalPaise: Number(textFrom(form, "expectedTotalPaise")),
  };
  let order: { id: string; window: object | null } | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/quotes/{id}/accept", { params: { path: { id } }, body });
      order = result.data;
      return result;
    },
    "",
  );
  if (order) redirect(order.window ? orderPage(order.id, "pay") : orderPath(order.id));
  return state;
}

export async function declineQuote(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/quotes/{id}/decline", { params: { path: { id } }, body: { reason: optionalFrom(form, "reason") } }), "Quote declined.");
}
