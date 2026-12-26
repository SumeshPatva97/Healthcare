"use client";

import { Heart } from "lucide-react";
import { useFormAction } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import type { FormAction } from "@/lib/api/form";

type WishlistFormProps = { saved: boolean; productName: string; /** Only the heart, for a card. */ icon?: boolean; /** Left out while we find out whether the product is saved. */ action?: FormAction };

const notReady: FormAction = async (state) => state;

export function WishlistForm({ saved, productName, action, icon = false }: WishlistFormProps) {
  const { state, pending, form } = useFormAction(action ?? notReady);
  const contents = (
    <>
      {/* The key plays the little beat again after each change. */}
      <Heart key={String(saved)} aria-hidden className={`size-5 ${saved ? "beat fill-current text-accent-text" : ""}`} />
      <span className={icon ? "sr-only" : ""}>
        {saved ? "Remove from wishlist" : "Save to wishlist"}
        <span className="sr-only">: {productName}</span>
      </span>
    </>
  );
  return (
    <form {...form} className="space-y-2">
      {icon ? (
        <button type="submit" disabled={!action} aria-disabled={pending || undefined} aria-busy={pending || undefined} className="icon-button">{contents}</button>
      ) : (
        <Button type="submit" variant="secondary" disabled={!action} loading={pending}>{contents}</Button>
      )}
      {/* The button already shows a success, so only a failure needs words on screen. */}
      <p role="status" className={!state.message || state.ok ? "sr-only" : icon ? "absolute top-0 right-full mr-2 w-36 rounded-xl bg-surface p-2 text-sm text-danger" : "text-danger"}>{state.message}</p>
    </form>
  );
}
