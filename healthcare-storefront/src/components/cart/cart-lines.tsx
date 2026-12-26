import Link from "next/link";
import { changeQuantity, removeLine } from "@/app/cart/actions";
import { ProductImage } from "@/components/catalogue/product-image";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { quantityRules, type CartLine } from "@/lib/cart";
import { formatPaise } from "@/lib/money";

function Line({ line, taxIncluded }: { line: CartLine; taxIncluded: boolean }) {
  const { variantId, product, name, image, quantity, unitPricePaise, beforeDiscountPaise, linePaise, problem } = line;
  const { min, step } = quantityRules(line);
  const title = `${product.name}, ${name}`;
  return (
    <li className="flex gap-4 py-5 first:pt-0 last:pb-0">
      <div className="size-20 shrink-0 overflow-hidden rounded-xl bg-raised sm:size-24">{image && <ProductImage image={image} alt="" />}</div>
      <div className="min-w-0 grow space-y-3">
        <div>
          <h2 className="font-bold break-words"><Link href={`/products/${product.slug}?variant=${encodeURIComponent(line.sku)}`} className="hover:underline">{product.name}</Link></h2>
          <p className="text-sm text-muted">{name}</p>
          {/* Without a price the product is no longer sold, and does not count. */}
          {unitPricePaise > 0 && (
            <>
              <p className="mt-1"><strong>{formatPaise(linePaise)}</strong> <span className="text-sm text-muted">{formatPaise(unitPricePaise)} each{beforeDiscountPaise > unitPricePaise && <>, usually <s>{formatPaise(beforeDiscountPaise)}</s></>}</span></p>
              {!taxIncluded && <p className="text-sm text-muted">Prices without GST</p>}
            </>
          )}
        </div>
        {problem && <p className="font-semibold text-danger">{problem}</p>}
        <div className="flex flex-wrap items-end gap-3">
          {unitPricePaise > 0 && (
            <ActionForm action={changeQuantity.bind(null, variantId)} submitLabel={<span>Update<span className="sr-only"> quantity of {title}</span></span>} variant="secondary" className="flex flex-wrap items-end gap-3">
              <div className="w-24"><FormField label="Quantity" name="quantity" type="number" required min={min} step={step} max={100_000} inputMode="numeric" defaultValue={quantity} /></div>
            </ActionForm>
          )}
          <ActionForm action={removeLine.bind(null, variantId)} submitLabel={<span>Remove<span className="sr-only"> {title}</span></span>} variant="secondary" className="space-y-2" />
        </div>
      </div>
    </li>
  );
}

export function CartLines({ lines, taxIncluded }: { lines: CartLine[]; taxIncluded: boolean }) {
  return <ul className="divide-y divide-line rounded-2xl border border-line bg-surface p-5">{lines.map((line) => <Line key={line.variantId} line={line} taxIncluded={taxIncluded} />)}</ul>;
}
