"use server";

import { change } from "@/lib/api/change";
import { textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import type { Cart } from "@/lib/cart";
import { loadCart } from "@/lib/cart-data";

const quantityFrom = (form: FormData) => Number(textFrom(form, "quantity"));
const line = (variantId: string) => ({ params: { path: { variantId } } });

/** The cart for the drawer. Null when it cannot be shown. */
export async function peekCart(): Promise<Cart | null> {
  return loadCart().catch(() => null);
}

export async function addToCart(variantId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/cart/items", { body: { variantId, quantity: quantityFrom(form) } }), "Added to your cart.");
}

export async function changeQuantity(variantId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.PATCH("/v1/store/cart/items/{variantId}", { ...line(variantId), body: { quantity: quantityFrom(form) } }), "Quantity changed.");
}

export async function removeLine(variantId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/cart/items/{variantId}", line(variantId)), "Removed.");
}

export async function applyCoupon(_state: FormState, form: FormData): Promise<FormState> {
  const state = await change(form, () => api.PUT("/v1/store/cart/coupon", { body: { code: textFrom(form, "coupon") } }), "Coupon added.");
  // The message already says what is wrong with the code, so it is not repeated beside the box.
  return { ...state, fields: undefined };
}

export async function removeCoupon(_state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.PUT("/v1/store/cart/coupon", { body: { code: null } }), "Coupon removed.");
}
