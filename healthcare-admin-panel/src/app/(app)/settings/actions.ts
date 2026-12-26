"use server";

import { numberFrom, optionalFrom, paiseFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";
import type { components } from "@/lib/api/schema";

type State = components["schemas"]["BusinessSettings"]["dispatchState"];

export const saveStockSettings = async (_state: FormState, form: FormData): Promise<FormState> => {
  const number = (name: string) => numberFrom(form, `stock.${name}`);
  const stock = { minShelfPercent: number("minShelfPercent"), minShelfDays: number("minShelfDays"), nearExpiryDays: number("nearExpiryDays"), reservationMinutes: number("reservationMinutes") };
  return save(form, () => api.PATCH("/v1/admin/settings", { body: { stock } }), "Stock settings saved.");
};

export const saveBusinessSettings = async (_state: FormState, form: FormData): Promise<FormState> => {
  const text = (name: string) => textFrom(form, `business.${name}`);
  const business = {
    dispatchState: optionalFrom(form, "business.dispatchState") as State,
    legalName: text("legalName"), gstin: text("gstin"), address: text("address"), email: text("email"), phone: text("phone"), fssaiLicence: text("fssaiLicence"),
    bankAccountName: text("bankAccountName"), bankAccountNumber: text("bankAccountNumber"), bankIfsc: text("bankIfsc"), bankName: text("bankName"),
    grievanceOfficer: text("grievanceOfficer"),
  };
  return save(form, () => api.PATCH("/v1/admin/settings", { body: { business } }), "Company details saved.");
};

export const saveCheckoutSettings = async (_state: FormState, form: FormData): Promise<FormState> => {
  const paise = (name: string) => paiseFrom(form, `checkout.${name}`);
  const checkout = {
    retailShippingPaise: paise("retailShippingPaise"), freeShippingFromPaise: paise("freeShippingFromPaise"),
    businessShippingBasePaise: paise("businessShippingBasePaise"), businessShippingPerKgPaise: paise("businessShippingPerKgPaise"),
    codEnabled: form.has("checkout.codEnabled"), codLimitPaise: paise("codLimitPaise"),
    quoteAbovePaise: paise("quoteAbovePaise"), refundApprovalPaise: paise("refundApprovalPaise"),
    bankTransferDays: numberFrom(form, "checkout.bankTransferDays"), returnDays: numberFrom(form, "checkout.returnDays"),
  };
  return save(form, () => api.PATCH("/v1/admin/settings", { body: { checkout } }), "Checkout rules saved.");
};

export const saveLeadSettings = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PATCH("/v1/admin/settings", { body: { leads: { fromNewsletter: form.has("leads.fromNewsletter") } } }), "Lead settings saved.");
