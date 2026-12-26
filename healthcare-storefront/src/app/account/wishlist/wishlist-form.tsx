"use client";

import { Heart } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { FormAction } from "@/lib/api/form";

type WishlistFormProps = { saved: boolean; productName: string; /** Left out while we find out whether the product is saved. */ action?: FormAction };

const notReady: FormAction = async (state) => state;

export function WishlistForm({ saved, productName, action }: WishlistFormProps) {
  const [state, submitAction, pending] = useActionState(action ?? notReady, {});
  return (
    <form action={submitAction} className="space-y-2">
      <Button type="submit" variant="secondary" disabled={!action} loading={pending}>
        <Heart aria-hidden className={`size-5 ${saved ? "fill-current text-accent-text" : ""}`} />
        <span>
          {saved ? "Remove from wishlist" : "Save to wishlist"}
          <span className="sr-only">: {productName}</span>
        </span>
      </Button>
      {/* The button already shows a success, so only a failure needs words on screen. */}
      <p role="status" className={state.message && !state.ok ? "text-danger" : "sr-only"}>{state.message}</p>
    </form>
  );
}
