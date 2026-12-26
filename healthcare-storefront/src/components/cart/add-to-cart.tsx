import { addToCart } from "@/app/cart/actions";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { quantityRules } from "@/lib/cart";
import type { StorePrice } from "@/lib/catalogue";

type AddToCartProps = { variantId: string; price: Pick<StorePrice, "minQuantity" | "multiple">; /** On a card: no quantity box, and the button names the product. */ cardOf?: string };

/** The label, the box and the button on one line. A message gets a line of its own. */
const ROW = "flex flex-wrap items-center gap-3 [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:gap-x-3 [&_input]:w-24 [&_label]:mb-0 [&>[role=status]]:order-last [&>[role=status]]:basis-full";

export function AddToCart({ variantId, price, cardOf }: AddToCartProps) {
  const { min, step } = quantityRules(price);
  return (
    <ActionForm
      key={variantId}
      action={addToCart.bind(null, variantId)}
      submitLabel={<span>Add to cart{cardOf && <span className="sr-only">: {cardOf}</span>}</span>}
      className={cardOf ? "space-y-2 [&>button]:w-full [&>button]:px-4" : ROW}
      done={<TextLink href="/cart">See your cart</TextLink>}
    >
      {cardOf ? <input type="hidden" name="quantity" value={min} /> : (
        <FormField label="Quantity" name="quantity" type="number" required min={min} step={step} max={100_000} inputMode="numeric" defaultValue={min} />
      )}
    </ActionForm>
  );
}
