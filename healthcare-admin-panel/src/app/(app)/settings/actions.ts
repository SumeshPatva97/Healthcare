"use server";

import { numberFrom, optionalFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";
import type { components } from "@/lib/api/schema";

type State = components["schemas"]["BusinessSettings"]["dispatchState"];

export const saveStockSettings = async (_state: FormState, form: FormData): Promise<FormState> => {
  const number = (name: string) => numberFrom(form, `stock.${name}`);
  const stock = { minShelfPercent: number("minShelfPercent"), minShelfDays: number("minShelfDays"), nearExpiryDays: number("nearExpiryDays"), reservationMinutes: number("reservationMinutes") };
  return save(form, () => api.PATCH("/v1/admin/settings", { body: { stock } }), "Stock settings saved.");
};
export const saveBusinessSettings = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PATCH("/v1/admin/settings", { body: { business: { dispatchState: optionalFrom(form, "business.dispatchState") as State } } }), "Business settings saved.");
