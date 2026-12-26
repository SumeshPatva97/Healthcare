import type { components } from "./api/schema";
import type { FormState } from "./api/form";

export type CheckoutPreview = components["schemas"]["Checkout"];
/** The amounts and choices worked out for what is typed in the form now. */
export type CheckoutState = FormState & { preview?: CheckoutPreview };

export function deliveryText({ status, minDays, maxDays }: NonNullable<CheckoutPreview["delivery"]>): string {
  if (status === "DELIVERABLE") return `We deliver to this PIN code, usually in ${minDays} to ${maxDays} days.`;
  if (status === "UNKNOWN") return "We could not check this PIN code right now. We will confirm the delivery date later.";
  return "Sorry, we do not deliver to this PIN code yet.";
}
