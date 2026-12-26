import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutForm, QuoteForm } from "@/components/checkout/checkout-form";
import { api } from "@/lib/api/server";
import { required } from "../account/require";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage({ searchParams }: PageProps<"/checkout">) {
  // Both have no data for a guest.
  const [{ data: account }, { data: saved }, { address: wanted }] = await Promise.all([api.GET("/v1/store/account"), api.GET("/v1/store/account/addresses"), searchParams]);
  const addresses = saved?.data ?? [];
  const usual = addresses.find(({ isDefault }) => isDefault) ?? addresses[0];
  const chosen = wanted === "new" ? undefined : (addresses.find(({ id }) => id === wanted) ?? usual);
  const preview = await required(api.POST("/v1/store/checkout/preview", { body: chosen ? { pincode: chosen.pincode } : {} }));
  const { lines, ready, needsQuote } = preview.cart;
  // The cart page says what is wrong.
  if (!lines.length || (!ready && !needsQuote)) redirect("/cart");

  const contact = account ? { email: account.email, phone: account.phone ?? "" } : null;
  const form = { preview, idempotencyKey: randomUUID(), contact, addresses, chosen };
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-extrabold">{needsQuote ? "Ask for a quote" : "Checkout"}</h1>
      {needsQuote ? <QuoteForm {...form} /> : <CheckoutForm {...form} />}
    </div>
  );
}
