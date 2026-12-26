"use server";

import { leaveFor } from "@/lib/api/change";
import { optionalFrom, submit, textFrom, typedValues, type FormState } from "@/lib/api/form";
import { addressFrom } from "@/lib/api/form-parts";
import { api } from "@/lib/api/server";
import type { CheckoutPreview, CheckoutState } from "@/lib/checkout";
import { formatPaise } from "@/lib/money";
import { orderPage, orderPath, type PaymentMethod } from "@/lib/orders";

const methodFrom = (form: FormData) => (textFrom(form, "paymentMethod") || undefined) as PaymentMethod | undefined;

async function previewOf(form: FormData): Promise<CheckoutPreview | undefined> {
  const pincode = textFrom(form, "shipping.pincode").trim();
  // A half-typed PIN code is reported when the order is placed. Until then it only means there is nothing to check.
  const body = { ...(/^[1-9]\d{5}$/.test(pincode) && { pincode }), paymentMethod: methodFrom(form) };
  return (await api.POST("/v1/store/checkout/preview", { body }).catch(() => null))?.data;
}

const EMPTY_CART = "Your cart is empty now. You may have placed this order already, or you have been logged out. Open your cart in another tab to check. What you typed stays here.";

export async function placeOrder(_state: CheckoutState, form: FormData): Promise<CheckoutState> {
  if (textFrom(form, "intent") === "update") {
    const preview = await previewOf(form);
    if (preview && !preview.cart.lines.length) return { message: EMPTY_CART, values: typedValues(form) };
    return { ok: Boolean(preview), message: preview ? "Total updated." : "The total could not be updated. Please try again.", values: typedValues(form), preview };
  }

  const expectedTotalPaise = Number(textFrom(form, "expectedTotalPaise"));
  const body = {
    idempotencyKey: textFrom(form, "idempotencyKey"),
    email: textFrom(form, "email"),
    phone: textFrom(form, "phone"),
    shipping: addressFrom(form, "shipping"),
    billing: form.get("billingSame") === "on" ? null : addressFrom(form, "billing"),
    paymentMethod: methodFrom(form) as PaymentMethod,
    note: optionalFrom(form, "note"),
    expectedTotalPaise,
    saveAddress: form.get("saveAddress") === "on",
    // The API refuses anything but true and explains why.
    acceptTerms: (form.get("acceptTerms") === "on") as true,
  };
  let order: { id: string; key: string | null; window: object | null } | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/orders", { body });
      order = result.data;
      return result;
    },
    "",
  );
  if (order) leaveFor(order.window ? orderPage(order.id, "pay", order.key) : orderPath(order.id, order.key));

  // An address without its own number uses the main one, where the mistake is shown already.
  for (const kind of ["shipping", "billing"]) if (!textFrom(form, `${kind}.phone`).trim()) delete state.fields?.[`${kind}.phone`];
  const preview = await previewOf(form);
  // The amounts on the page stay, because an empty cart has no order to show.
  if (preview && !preview.cart.lines.length) return { ...state, message: EMPTY_CART };
  const total = preview?.cart.totals.totalPaise;
  if (total === undefined || total === expectedTotalPaise) return { ...state, preview };
  return { ...state, preview, message: `The total is now ${formatPaise(total)}, because a price or offer has changed. Check it, then place the order again.` };
}

export async function askForQuote(_state: FormState, form: FormData): Promise<FormState> {
  const body = { idempotencyKey: textFrom(form, "idempotencyKey"), shipping: addressFrom(form, "shipping"), note: optionalFrom(form, "note") };
  let id: string | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/quotes", { body });
      id = result.data?.id;
      return result;
    },
    "",
  );
  if (id) leaveFor(`/account/quotes/${id}`);
  return state;
}
