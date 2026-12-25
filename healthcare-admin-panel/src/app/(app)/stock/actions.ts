"use server";

import { redirect } from "next/navigation";
import { numberFrom, optionalFrom, paiseFrom, submit, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

const path = (form: FormData) => ({ params: { path: { id: textFrom(form, "id") } } });
const reason = (form: FormData) => ({ reason: textFrom(form, "reason") });

export async function receiveBatch(_state: FormState, form: FormData): Promise<FormState> {
  let batch = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/batches", {
        body: {
          variantId: textFrom(form, "variantId"), batchNumber: textFrom(form, "batchNumber"), manufacturedOn: textFrom(form, "manufacturedOn"), expiresOn: textFrom(form, "expiresOn"),
          mrpPaise: paiseFrom(form, "mrpPaise"), quantity: numberFrom(form, "quantity"), reference: optionalFrom(form, "reference") ?? undefined,
        },
      });
      batch = result.data?.id ?? "";
      return result;
    },
    "Received.",
  );
  if (batch) redirect(`/stock/batches/${batch}`);
  return state;
}

export async function moveStock(_state: FormState, form: FormData): Promise<FormState> {
  const choice = textFrom(form, "type");
  const amount = Math.abs(numberFrom(form, "quantity"));
  const type = choice === "RECEIPT" || choice === "DAMAGE" ? choice : "ADJUSTMENT";
  const quantity = choice === "RECEIPT" || choice === "ADD" ? amount : -amount;
  return save(form, () => api.POST("/v1/admin/batches/{id}/movements", { ...path(form), body: { type, quantity, ...reason(form), reference: optionalFrom(form, "reference") ?? undefined } }), "Stock changed.");
}

export const blockBatch = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/batches/{id}/block", { ...path(form), body: reason(form) }), "This batch is no longer sold.");
export const unblockBatch = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/batches/{id}/unblock", { ...path(form), body: reason(form) }), "This batch is sold again.");
export const recallBatch = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/recalls", { body: { batchId: textFrom(form, "id"), ...reason(form) } }), "Batch recalled.");
