import type { Metadata } from "next";
import { countFilters, listingHref, type Listing, type Product } from "./catalogue";

/** The full address of a page, for search engines and shared links. */
export const siteUrl = (path: string) => new URL(path, process.env.SITE_URL || "http://localhost:3000").href;

/** A text as one line, short enough for a search result. */
export const shorten = (text: string | null) => text?.replaceAll(/\s+/g, " ").trim().slice(0, 160) || undefined;

export type Crumb = { name: string; path: string };

export const breadcrumbData = (crumbs: Crumb[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map(({ name, path }, index) => ({ "@type": "ListItem", position: index + 1, name, item: siteUrl(path) })),
});

/** Product details for search engines. Business prices are private, so only retail prices are ever included. */
export function productData({ name, slug, summary, description, images, brand, rating, variants }: Product) {
  const address = siteUrl(`/products/${slug}`);
  const offers = variants.flatMap(({ sku, price, availability }) =>
    price.taxIncluded
      ? [{
          "@type": "Offer",
          sku,
          url: variants.length > 1 ? `${address}?variant=${encodeURIComponent(sku)}` : address,
          priceCurrency: "INR",
          price: (price.pricePaise / 100).toFixed(2),
          availability: `https://schema.org/${availability === "OUT_OF_STOCK" ? "OutOfStock" : "InStock"}`,
        }]
      : [],
  );
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    url: address,
    description: summary ?? description ?? undefined,
    image: images.map(({ url }) => siteUrl(url)),
    brand: { "@type": "Brand", name: brand.name },
    ...(offers.length && { offers }),
    ...(rating && { aggregateRating: { "@type": "AggregateRating", ratingValue: rating.average, reviewCount: rating.count } }),
  };
}

/** Search results stay out of search engines. A filtered or sorted list counts as the plain list it comes from. */
export function listingMetadata(path: string, listing: Listing, title: string, description: string): Metadata {
  if (listing.q) return { title, robots: { index: false } };
  const plain = countFilters(listing) === 0 && listing.sort === "newest";
  return {
    title: listing.page > 1 ? `${title}, page ${listing.page}` : title,
    description,
    alternates: { canonical: siteUrl(plain ? listingHref(path, listing) : path) },
  };
}
