import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { AddToCart } from "@/components/cart/add-to-cart";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { Gallery } from "@/components/catalogue/gallery";
import { JsonLd } from "@/components/catalogue/json-ld";
import { Price } from "@/components/catalogue/price";
import { ProductDetails } from "@/components/catalogue/product-details";
import { QuantityPrices } from "@/components/catalogue/quantity-prices";
import { Rating } from "@/components/catalogue/rating";
import { VariantChoice } from "@/components/catalogue/variant-choice";
import { ProductGrid } from "@/components/product-card";
import { DeliveryCheck } from "@/components/product/delivery-check";
import { ProductEnquiry } from "@/components/product/product-enquiry";
import { ProductReviews } from "@/components/product/product-reviews";
import { WishlistButton } from "@/components/product/wishlist-button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { AVAILABILITY, categoryTrail, chooseVariant } from "@/lib/catalogue";
import { loadCategories } from "@/lib/catalogue-public";
import { productData, siteUrl } from "@/lib/catalogue-seo";
import { leaveFor } from "@/lib/content";

/** Kept for this one page view only, because the price depends on who is asking. */
const findProduct = cache(async (slug: string) => {
  const { data, response } = await api.GET("/v1/store/products/{slug}", { params: { path: { slug } } });
  if (data) return data;
  if (response.status === 404 || response.status === 400) return leaveFor(`/products/${slug}`);
  throw new Error(`The API answered with status ${response.status}`);
});

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { name, brand, slug, summary, description, images } = await findProduct((await params).slug);
  const title = name.toLowerCase().includes(brand.name.toLowerCase()) ? name : `${name} by ${brand.name}`;
  const about = (summary ?? description ?? "").replaceAll(/\s+/g, " ").slice(0, 160) || undefined;
  const canonical = siteUrl(`/products/${slug}`);
  return {
    title,
    description: about,
    alternates: { canonical },
    openGraph: { title, description: about, url: canonical, images: images.slice(0, 1).map(({ url, width, height, alt }) => ({ url: siteUrl(url), width, height, alt })) },
  };
}

async function Related({ category, exclude }: { category: string; exclude: string }) {
  const { data } = await api.GET("/v1/store/products", { params: { query: { category, pageSize: 5 } } });
  const products = (data?.data ?? []).filter(({ id }) => id !== exclude).slice(0, 4);
  if (!products.length) return null;
  return (
    <section aria-labelledby="related" className="space-y-5">
      <h2 id="related" className="text-2xl font-extrabold tracking-tight">You may also like</h2>
      <ProductGrid products={products} />
    </section>
  );
}

export default async function ProductPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  const [product, categories, query] = await Promise.all([findProduct((await params).slug), loadCategories(), searchParams]);
  const variant = chooseVariant(product.variants, query.variant);
  if (!variant) return leaveFor(`/products/${product.slug}`);
  const { id, name, slug, brand, classification, summary, rating, images } = product;
  const { label, tone } = AVAILABILITY[variant.availability];
  // The most exact category gives the longest way back.
  const trail = product.categories.map((category) => categoryTrail(categories, category.slug)).sort((a, b) => b.length - a.length)[0] ?? [];
  const crumbs = [{ name: "Home", path: "/" }, { name: "Products", path: "/products" }, ...trail.map((row) => ({ name: row.name, path: `/categories/${row.slug}` })), { name, path: `/products/${slug}` }];
  const category = trail.at(-1)?.slug;
  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <Breadcrumbs crumbs={crumbs} />
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
          <Gallery images={images} />
          <div className="space-y-5">
            <div className="space-y-2">
              {classification.herbal && <Badge tone="herbal">Ayurvedic</Badge>}
              <p><Link href={`/products?brand=${brand.slug}`} className="inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-ink">{brand.name}</Link></p>
              <h1 className="text-3xl font-extrabold tracking-tight text-balance break-words">{name}</h1>
              {rating && <p><Rating rating={rating} /></p>}
              {summary && <p className="text-lg text-muted">{summary}</p>}
            </div>
            <VariantChoice slug={slug} variants={product.variants} chosen={variant.id} />
            <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
              <Price price={variant.price} large />
              <p className="flex flex-wrap items-center gap-3"><Badge tone={tone}>{label}</Badge><span className="text-muted">Net quantity: {variant.netQuantity}</span></p>
              <QuantityPrices price={variant.price} />
              {variant.availability !== "OUT_OF_STOCK" && <AddToCart variantId={variant.id} price={variant.price} />}
              <WishlistButton productId={id} productName={name} />
            </div>
            <DeliveryCheck />
          </div>
        </div>
      </div>
      <ProductDetails product={product} variant={variant} />
      <ProductEnquiry productId={id} productName={name} />
      <ProductReviews slug={slug} />
      {category && <Related category={category} exclude={id} />}
      <JsonLd data={productData(product)} />
    </div>
  );
}
