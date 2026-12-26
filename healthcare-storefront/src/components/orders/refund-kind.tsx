"use client";

import { useFormResult } from "@/components/ui/action-form";

const KINDS = { UPI: "UPI", BANK: "Bank account" };

export function RefundKind() {
  const chosen = useFormResult().values?.["destination.kind"] ?? "UPI";
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">Send the money to</legend>
      <div className="flex flex-wrap gap-x-6">
        {Object.entries(KINDS).map(([kind, label]) => (
          <label key={`${kind}-${chosen}`} className="flex min-h-11 items-center gap-3">
            <input type="radio" name="destination.kind" value={kind} defaultChecked={kind === chosen} className="size-5 accent-accent" />{label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
