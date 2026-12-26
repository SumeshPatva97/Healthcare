import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { AVAILABILITY, type ProductCardData } from "@/lib/catalogue";
import { AddToCart } from "./cart/add-to-cart";
import { Price } from "./catalogue/price";
import { ProductImage } from "./catalogue/product-image";
import { Rating } from "./catalogue/rating";

/** `priority` loads the picture at once. `heading` keeps the heading order right when no title comes before the cards. */
type ProductCardProps = { product: ProductCardData; priority?: boolean; heading?: "h2" | "h3" };

export function ProductCard({ product, priority, heading: Heading = "h3" }: ProductCardProps) {
  const { name, slug, brand, herbal, image, netQuantity, variantCount, variantId, from, availability, rating } = product;
  const { label, tone } = AVAILABILITY[availability];
  return (
    <article className="relative flex h-full flex-col rounded-2xl border border-line bg-surface p-3 transition-colors hover:border-control sm:p-4">
      <div className="relative mb-4 aspect-square overflow-hidden rounded-xl bg-raised">
        {/* The name is right below, so the picture is decoration here. */}
        {image && <ProductImage image={image} alt="" priority={priority} />}
        {/* Labels sit on the image area, so names and prices line up across cards. */}
        <div className="absolute inset-x-2 top-2 flex flex-wrap gap-2">
          {herbal && <Badge tone="herbal">Ayurvedic</Badge>}
          {availability !== "IN_STOCK" && <Badge tone={tone}>{label}</Badge>}
        </div>
      </div>
      <p className="text-sm text-muted">{brand}</p>
      <Heading className="font-bold break-words">
        <Link href={`/products/${slug}`} className="after:absolute after:inset-0 after:rounded-2xl">{name}</Link>
      </Heading>
      <p className="text-sm text-muted">{variantCount > 1 ? `${variantCount} options` : netQuantity}</p>
      {rating && <Rating rating={rating} />}
      <div className="mt-auto pt-3">
        <Price price={from} from={variantCount > 1} />
        {from.minQuantity > 1 && <p className="text-sm text-muted">Smallest order: {from.minQuantity} units</p>}
      </div>
      {/* Above the link that covers the whole card. */}
      {variantId && availability !== "OUT_OF_STOCK" && <div className="relative z-10 pt-3"><AddToCart variantId={variantId} price={from} cardOf={name} /></div>}
    </article>
  );
}

/** Cards in a grid. The first picture is loaded at once when the grid opens a page. */
export function ProductGrid({ products, priority = false, heading }: { products: ProductCardData[]; priority?: boolean; heading?: ProductCardProps["heading"] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {products.map((product, index) => <li key={product.id}><ProductCard product={product} priority={priority && index === 0} heading={heading} /></li>)}
    </ul>
  );
}
