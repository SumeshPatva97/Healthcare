import { addToCart } from "@/app/cart/actions";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { quantityRules } from "@/lib/cart";
import type { StorePrice } from "@/lib/catalogue";

type AddToCartProps = { variantId: string; price: Pick<StorePrice, "minQuantity" | "multiple">; /** On a card: no quantity box, and the button names the product. */ cardOf?: string };

export function AddToCart({ variantId, price, cardOf }: AddToCartProps) {
  const { min, step } = quantityRules(price);
  return (
    <ActionForm
      key={variantId}
      action={addToCart.bind(null, variantId)}
      submitLabel={<span>Add to cart{cardOf && <span className="sr-only">: {cardOf}</span>}</span>}
      variant={cardOf ? "secondary" : "primary"}
      className={cardOf ? "space-y-2" : "space-y-3"}
      done={<TextLink href="/cart">See your cart</TextLink>}
    >
      {cardOf ? <input type="hidden" name="quantity" value={min} /> : (
        <div className="max-w-32"><FormField label="Quantity" name="quantity" type="number" required min={min} step={step} max={100_000} inputMode="numeric" defaultValue={min} /></div>
      )}
    </ActionForm>
  );
}
