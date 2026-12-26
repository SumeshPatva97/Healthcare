"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { change } from "@/lib/api/change";
import type { FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import { COME_BACK, COME_BACK_SECONDS } from "./come-back";

/** Saves a product or takes it out. A visitor is sent to log in first. */
export async function setSaved(productId: string, save: boolean, _state: FormState, form: FormData): Promise<FormState> {
  const product = { params: { path: { productId } } };
  let status = 0;
  const state = await change(
    form,
    async () => {
      const result = save ? await api.PUT("/v1/store/wishlist/{productId}", product) : await api.DELETE("/v1/store/wishlist/{productId}", product);
      status = result.response.status;
      return result;
    },
    save ? "Saved to your wishlist." : "Removed from your wishlist.",
  );
  if (status !== 401) return state;
  const jar = await cookies();
  jar.set(COME_BACK, productId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: COME_BACK_SECONDS });
  redirect("/login");
}
