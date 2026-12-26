"use server";

import { jsonFrom, numberFrom, optionalFrom, optionalNumberFrom, optionalPaiseFrom, paiseFrom, textFrom, timeFrom, toPaise, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

export const addPriceList = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/price-lists", { body: { name: textFrom(form, "name") } }), "Price list added.");

export async function savePrices(_state: FormState, form: FormData): Promise<FormState> {
  const breaks = jsonFrom<{ minQuantity: string; pricePaise: string }>(form, "breaks").map((row) => ({ minQuantity: Number(row.minQuantity || NaN), pricePaise: toPaise(row.pricePaise) }));
  return save(form, () => api.PUT("/v1/admin/price-lists/{id}/prices/{variantId}", { params: { path: { id: textFrom(form, "id"), variantId: textFrom(form, "variantId") } }, body: { breaks } }), "Prices saved.");
}

type Kind = "PERCENT" | "AMOUNT";
type Audience = "ALL" | "RETAIL" | "BUSINESS";
/** Percentages are typed as 12.5 and sent in hundredths of a percent. */
const offer = (form: FormData) => {
  const kind = textFrom(form, "kind") as Kind;
  return {
    kind,
    value: kind === "PERCENT" ? Math.round(numberFrom(form, "value") * 100) : paiseFrom(form, "value"),
    audience: textFrom(form, "audience") as Audience,
    startsAt: timeFrom(form, "startsAt") ?? "",
    endsAt: timeFrom(form, "endsAt"),
  };
};

export async function saveDiscount(_state: FormState, form: FormData): Promise<FormState> {
  const id = textFrom(form, "id");
  const [type = "", target = ""] = textFrom(form, "target").split(":");
  const body = { name: textFrom(form, "name"), ...offer(form), target: target ? { type: type as "BRAND" | "CATEGORY" | "PRODUCT", id: target } : null };
  return save(form, () => (id ? api.PUT("/v1/admin/discounts/{id}", { params: { path: { id } }, body }) : api.POST("/v1/admin/discounts", { body })), id ? "Discount saved." : "Discount added.");
}
export const deleteDiscount = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.DELETE("/v1/admin/discounts/{id}", { params: { path: { id: textFrom(form, "id") } } }), "Discount deleted.");

export async function saveCoupon(_state: FormState, form: FormData): Promise<FormState> {
  const id = textFrom(form, "id");
  const body = {
    // The box is not called "code", because login codes are never sent back to a form.
    code: textFrom(form, "couponCode"),
    ...offer(form),
    minOrderPaise: optionalPaiseFrom(form, "minOrderPaise") ?? 0,
    maxDiscountPaise: optionalPaiseFrom(form, "maxDiscountPaise"),
    usageLimit: optionalNumberFrom(form, "usageLimit"),
    perCustomerLimit: optionalNumberFrom(form, "perCustomerLimit"),
  };
  const state = await save(form, () => (id ? api.PUT("/v1/admin/coupons/{id}", { params: { path: { id } }, body }) : api.POST("/v1/admin/coupons", { body })), id ? "Coupon saved." : "Coupon added.");
  return state.fields?.code ? { ...state, fields: { ...state.fields, couponCode: state.fields.code } } : state;
}

export const setBusinessPriceList = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PUT("/v1/admin/organisations/{id}/price-list", { params: { path: { id: textFrom(form, "id") } }, body: { priceListId: optionalFrom(form, "priceListId") } }), "Price list saved.");

export const addTaxClass = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () => api.POST("/v1/admin/tax-rates", { body: { name: textFrom(form, "name"), hsnCode: textFrom(form, "hsnCode"), rateBasisPoints: Math.round(numberFrom(form, "rateBasisPoints") * 100), startsOn: textFrom(form, "startsOn") } }),
    "HSN code added.",
  );
export const changeTaxRate = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () => api.POST("/v1/admin/tax-rates/{id}/rates", { params: { path: { id: textFrom(form, "id") } }, body: { rateBasisPoints: Math.round(numberFrom(form, "rateBasisPoints") * 100), startsOn: textFrom(form, "startsOn") } }),
    "New rate saved.",
  );
