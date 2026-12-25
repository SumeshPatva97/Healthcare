"use server";

import { submit, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function sendEnquiry(_state: FormState, form: FormData): Promise<FormState> {
  const text = (name: string) => textFrom(form, name);
  const body = {
    kind: text("kind") as "CONTACT" | "PRODUCT" | "FEEDBACK",
    name: text("name"),
    email: text("email"),
    phone: text("phone").trim() || null,
    message: text("message"),
    productId: text("productId") || null,
    website: text("website"),
  };
  return submit(form, () => api.POST("/v1/store/enquiries", { body }), "Thank you. We have your message and will answer by email or phone.");
}
