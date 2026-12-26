"use client";

import { useId } from "react";
import { useFormResult } from "@/components/ui/action-form";
import { PAYMENT_METHODS } from "@/lib/orders";

const METHODS = ["ONLINE", "BANK_TRANSFER"] as const;

/** The two ways a business can pay. */
export function PaymentChoice() {
  const { values, fields } = useFormResult();
  const wanted = values?.paymentMethod ?? "ONLINE";
  const error = fields?.paymentMethod;
  const id = useId();
  return (
    <fieldset aria-describedby={error && id} data-invalid={error ? true : undefined} className="space-y-3">
      <legend className="mb-1.5 font-semibold">How do you want to pay?</legend>
      {METHODS.map((method) => (
        <label key={`${method}-${wanted}`} className="flex gap-3 rounded-xl border border-control p-4 has-checked:border-accent has-checked:ring-1 has-checked:ring-accent">
          <input type="radio" name="paymentMethod" value={method} required defaultChecked={method === wanted} className="mt-0.5 size-5 shrink-0 accent-accent" />
          <span><strong>{PAYMENT_METHODS[method].label}</strong><span className="block text-sm text-muted">{PAYMENT_METHODS[method].about}</span></span>
        </label>
      ))}
      {error && <p id={id} className="text-sm text-danger">{error}</p>}
    </fieldset>
  );
}
