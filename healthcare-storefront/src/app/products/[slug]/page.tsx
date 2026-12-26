import { ArrowRight } from "lucide-react";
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
import { ProductTiles } from "@/components/product-card";
import { DeliveryCheck } from "@/components/product/delivery-check";
import { ProductEnquiry } from "@/components/product/product-enquiry";
import { ProductReviews } from "@/components/product/product-reviews";
import { WishlistButton } from "@/components/product/wishlist-button";
import { TitleBar } from "@/components/title-bar";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { AVAILABILITY, categoryTrail, chooseVariant } from "@/lib/catalogue";
import { loadCategories } from "@/lib/catalogue-public";
import { productData, shorten, siteUrl } from "@/lib/catalogue-seo";
import { leaveFor } from "@/lib/content";
import { findModel } from "@/lib/product-model";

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
  const about = shorten(summary ?? description);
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
    <section aria-labelledby="related" className="space-y-6">
      <TitleBar id="related">Other products you may like</TitleBar>
      <ProductTiles products={products} />
    </section>
  );
}

/** A longer text gets a section of its own, so that the pictures do not stand beside an empty column. */
const SHORT_TEXT = 900;

export default async function ProductPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  const { slug: address } = await params;
  const [product, categories, query, model] = await Promise.all([findProduct(address), loadCategories(), searchParams, findModel(address)]);
  const variant = chooseVariant(product.variants, query.variant);
  if (!variant) return leaveFor(`/products/${product.slug}`);
  const { id, name, slug, brand, classification, summary, description, rating, images, next } = product;
  const { label, tone } = AVAILABILITY[variant.availability];
  const isShort = (description?.length ?? 0) <= SHORT_TEXT;
  const about = [summary, isShort && description].filter(Boolean).join("\n\n");
  // The most exact category gives the longest way back.
  const trail = product.categories.map((category) => categoryTrail(categories, category.slug)).sort((a, b) => b.length - a.length)[0] ?? [];
  const crumbs = [{ name: "Home", path: "/" }, { name: "Products", path: "/products" }, ...trail.map((row) => ({ name: row.name, path: `/categories/${row.slug}` })), { name, path: `/products/${slug}` }];
  const category = trail.at(-1)?.slug;
  const facts = [
    { name: "Type", value: classification.name, href: `/products?classification=${classification.key}` },
    { name: "Brand", value: brand.name, href: `/brands/${brand.slug}` },
    { name: "Net quantity", value: variant.netQuantity },
  ];
  return (
    <div className="space-y-10">
      <div className="space-y-6">
        <Breadcrumbs crumbs={crumbs} />
        <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2 lg:gap-12">
          <Gallery images={images} name={name} morph={`product-${id}`} model={model} />
          <div className="divide-y divide-line *:py-5 *:first:pt-0">
            <div className="space-y-4">
              <h1 className="headline text-4xl text-balance break-words sm:text-6xl">{name}</h1>
              {rating && <p><Rating rating={rating} /></p>}
              <Price price={variant.price} large />
              <p className="flex flex-wrap items-center gap-2"><Badge tone={tone}>{label}</Badge>{classification.herbal && <Badge tone="herbal">Ayurvedic</Badge>}</p>
              <VariantChoice slug={slug} variants={product.variants} chosen={variant.id} />
              <QuantityPrices price={variant.price} />
              {variant.availability !== "OUT_OF_STOCK" && <AddToCart variantId={variant.id} price={variant.price} />}
              <WishlistButton productId={id} productName={name} />
            </div>
            <dl>
              {facts.map(({ name, value, href }) => (
                <div key={name} className="flex flex-wrap items-center gap-x-2">
                  <dt className="text-muted">{name}:</dt>
                  <dd className="break-words">{href ? <Link href={href} className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4">{value}</Link> : value}</dd>
                </div>
              ))}
            </dl>
            {about && <section aria-labelledby="about" className="space-y-2"><h2 id="about" className="text-lg font-bold">Description</h2><p className="whitespace-pre-line text-muted">{about}</p></section>}
            <DeliveryCheck />
          </div>
        </div>
        {next && <p className="text-right"><Link href={`/products/${next.slug}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-text underline-offset-4 hover:underline">Next product<span className="sr-only">: {next.name}</span><ArrowRight aria-hidden className="size-5" /></Link></p>}
      </div>
      <ProductDetails product={product} variant={variant} description={isShort ? null : description} />
      <ProductEnquiry productId={id} productName={name} />
      <ProductReviews slug={slug} />
      {category && <Related category={category} exclude={id} />}
      <JsonLd data={productData(product)} />
    </div>
  );
}
