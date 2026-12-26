import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { LinkButton } from "@/components/link-button";
import { Badge } from "@/components/ui/badge";
import { AVAILABILITY, type ProductCardData } from "@/lib/catalogue";
import { formatPaise, savedPercent } from "@/lib/money";
import { AddToCart } from "./cart/add-to-cart";
import { Price } from "./catalogue/price";
import { ProductImage } from "./catalogue/product-image";
import { Rating } from "./catalogue/rating";
import { QuickView } from "./product/quick-view";
import { WishlistHeart } from "./product/wishlist-heart";

/** `priority` loads the picture at once. `heading` keeps the heading order right when no title comes before the cards. */
type ProductCardProps = { product: ProductCardData; priority?: boolean; heading?: "h2" | "h3"; /** Small buttons on the picture. */ tools?: ReactNode; /** Lets the picture move to its place on the product page. Only where a product appears once. */ morph?: boolean };

export function ProductCard({ product, priority, heading: Heading = "h3", tools, morph = false }: ProductCardProps) {
  const { name, slug, brand, herbal, summary, image, netQuantity, variantCount, variantId, from, availability, rating } = product;
  const { label, tone } = AVAILABILITY[availability];
  // A business price has no GST in it, so it is not compared with the MRP.
  const saved = from.taxIncluded ? savedPercent(from.mrpPaise, from.pricePaise) : 0;
  const href = `/products/${slug}`;
  const mustChoose = variantCount > 1 && availability !== "OUT_OF_STOCK";
  return (
    <article className="relative flex h-full flex-col card p-3 text-center transition-colors hover:border-control sm:p-6">
      <div className="relative mb-4 aspect-square overflow-hidden rounded-lg bg-raised">
        {/* The name is right below, so the picture is decoration here. */}
        {image && (morph
          ? <ViewTransition name={`product-${product.id}`} share="morph" default="none"><ProductImage image={image} alt="" priority={priority} /></ViewTransition>
          : <ProductImage image={image} alt="" priority={priority} />)}
        {/* Labels sit on the image area, so names and prices line up across cards. */}
        <div className={`absolute top-2 left-2 flex flex-wrap gap-2 ${tools ? "right-14" : "right-2"}`}>
          {saved > 0 && <span className="rounded-md bg-bar px-2 py-0.5 text-sm font-semibold text-on-bar">Save {saved}%</span>}
          {herbal && <Badge tone="herbal">Ayurvedic</Badge>}
          {availability !== "IN_STOCK" && <Badge tone={tone}>{label}</Badge>}
        </div>
        {tools && <div className="absolute top-2 right-2 z-10 flex flex-col gap-2">{tools}</div>}
      </div>
      <Heading className="line-clamp-2 text-base font-bold break-words text-accent-text sm:text-lg">
        <Link href={href} className="after:absolute after:inset-0 after:rounded-xl">{name}</Link>
      </Heading>
      <p className="text-sm text-muted">{brand}, {variantCount > 1 ? `${variantCount} options` : netQuantity}</p>
      {summary && <p className="mt-2 line-clamp-2 max-sm:hidden">{summary}</p>}
      {rating && <p className="mt-1"><Rating rating={rating} /></p>}
      <div className="mt-auto pt-3">
        <Price price={from} from={variantCount > 1} card />
        {from.minQuantity > 1 && <p className="text-sm text-muted">Smallest order: {from.minQuantity} units</p>}
      </div>
      {/* Above the link that covers the whole card. */}
      <div className="relative z-10 flex flex-wrap items-end justify-center gap-2 pt-4 max-sm:flex-col max-sm:items-stretch">
        {variantId && availability !== "OUT_OF_STOCK" && <AddToCart variantId={variantId} price={from} cardOf={name} />}
        <LinkButton href={href} variant={mustChoose ? "primary" : "secondary"}><span>{mustChoose ? "Options" : "View"}<span className="sr-only">: {name}</span></span></LinkButton>
      </div>
    </article>
  );
}

/** Cards in a grid. The first picture is loaded at once when the grid opens a page. */
export function ProductGrid({ products, priority = false, heading, morph }: { products: ProductCardData[] } & Pick<ProductCardProps, "priority" | "heading" | "morph">) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
      {products.map((product, index) => <li key={product.id} data-reveal={index > 2 ? "" : undefined}><ProductCard product={product} priority={priority && index === 0} heading={heading} morph={morph} tools={<><WishlistHeart productId={product.id} productName={product.name} /><QuickView slug={product.slug} name={product.name} /></>} /></li>)}
    </ul>
  );
}

/** Small cards with only a picture, the price and the name. */
export function ProductTiles({ products }: { products: ProductCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-4">
      {products.map(({ id, slug, name, image, from, variantCount }) => (
        <li key={id} className="relative flex flex-col card p-3 text-center transition-colors hover:border-control sm:p-4">
          <div className="mb-3 aspect-square overflow-hidden rounded-lg bg-raised">{image && <ProductImage image={image} alt="" />}</div>
          <h3 className="order-last line-clamp-2 font-semibold break-words text-accent-text"><Link href={`/products/${slug}`} className="after:absolute after:inset-0 after:rounded-xl">{name}</Link></h3>
          <p className="text-lg font-bold">{variantCount > 1 && <span className="text-sm font-semibold">From </span>}{formatPaise(from.pricePaise)}{!from.taxIncluded && <span className="text-sm font-normal text-muted"> + GST</span>}</p>
        </li>
      ))}
    </ul>
  );
}
