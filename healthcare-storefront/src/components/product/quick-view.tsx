"use client";

import { Eye } from "lucide-react";
import { useState } from "react";
import { peekProduct } from "@/app/products/actions";
import { AddToCart } from "@/components/cart/add-to-cart";
import { Price } from "@/components/catalogue/price";
import { ProductImage } from "@/components/catalogue/product-image";
import { LinkButton } from "@/components/link-button";
import { Badge } from "@/components/ui/badge";
import { GlassModal } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/more-fields";
import { AVAILABILITY, chooseVariant, type Product } from "@/lib/catalogue";

function Contents({ product }: { product: Product }) {
  const { slug, summary, brand, images, variants } = product;
  const [chosen, setChosen] = useState<string>();
  const variant = chooseVariant(variants, chosen);
  if (!variant) return null;
  const { label, tone } = AVAILABILITY[variant.availability];
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="overflow-hidden rounded-2xl bg-raised">{images[0] && <ProductImage image={images[0]} priority />}</div>
      <div className="space-y-4">
        <p className="text-muted">{brand.name}, {variant.netQuantity}</p>
        <Price price={variant.price} large />
        <p><Badge tone={tone}>{label}</Badge></p>
        {variants.length > 1 && <SelectField filter label="Option" name="option" value={variant.id} onChange={({ target }) => setChosen(target.value)} options={variants.map(({ id, name }) => ({ value: id, label: name }))} />}
        {summary && <p className="text-muted">{summary}</p>}
        {variant.availability !== "OUT_OF_STOCK" && <AddToCart variantId={variant.id} price={variant.price} />}
        <LinkButton href={`/products/${slug}?variant=${encodeURIComponent(variant.sku)}`} variant="secondary">Ingredients and all details</LinkButton>
      </div>
    </div>
  );
}

/** Looks at a product without leaving the list. */
export function QuickView({ slug, name }: { slug: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<Product | "loading" | "failed">("loading");
  const show = () => {
    setOpen(true);
    peekProduct(slug).then((answer) => setProduct(answer ?? "failed"), () => setProduct("failed"));
  };
  return (
    <>
      <button type="button" onClick={show} className="icon-button max-sm:hidden">
        <Eye aria-hidden className="size-5" />
        <span className="sr-only">Quick look: {name}</span>
      </button>
      <GlassModal open={open} onClose={() => setOpen(false)} title={name}>
        {product === "loading" ? <p role="status" className="min-h-40 text-muted">Loading the product</p>
          : product === "failed" ? <div className="space-y-4"><p role="status">This could not be shown here.</p><LinkButton href={`/products/${slug}`}>Open the product page</LinkButton></div>
          : <Contents product={product} />}
      </GlassModal>
    </>
  );
}
