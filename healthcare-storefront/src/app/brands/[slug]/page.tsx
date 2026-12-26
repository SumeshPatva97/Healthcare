import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { ProductList } from "@/components/catalogue/product-list";
import { readListing } from "@/lib/catalogue";
import { loadBrands } from "@/lib/catalogue-public";
import { listingMetadata } from "@/lib/catalogue-seo";
import { leaveFor } from "@/lib/content";

/** The brand of the page is no filter, so it is left out of the address. */
const listingOf = async (query: PageProps<"/brands/[slug]">["searchParams"]) => ({ ...readListing(await query), brand: undefined });
const find = async (slug: string) => (await loadBrands()).find(({ value }) => value === slug) ?? (await leaveFor(`/brands/${slug}`));

export async function generateMetadata({ params, searchParams }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  const { name, value } = await find((await params).slug);
  return listingMetadata(`/brands/${value}`, await listingOf(searchParams), name, `Products by ${name}, with ingredients, prices and country of origin.`);
}

export default async function BrandPage({ params, searchParams }: PageProps<"/brands/[slug]">) {
  const { name, value } = await find((await params).slug);
  const path = `/brands/${value}`;
  return (
    <div className="space-y-6">
      <Breadcrumbs crumbs={[{ name: "Home", path: "/" }, { name: "Brands", path: "/brands" }, { name, path }]} />
      <div className="space-y-2 py-4 sm:py-8">
        <p className="eyebrow">Brand</p>
        <h1 className="headline text-5xl break-words sm:text-7xl">{name}</h1>
      </div>
      <ProductList path={path} listing={await listingOf(searchParams)} brand={value} />
    </div>
  );
}
