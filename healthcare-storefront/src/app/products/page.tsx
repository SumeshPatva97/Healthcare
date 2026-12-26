import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { ProductList } from "@/components/catalogue/product-list";
import { TitleBar } from "@/components/title-bar";
import { categoryTabs, readListing } from "@/lib/catalogue";
import { loadCategories } from "@/lib/catalogue-public";
import { listingMetadata } from "@/lib/catalogue-seo";

export async function generateMetadata({ searchParams }: PageProps<"/products">): Promise<Metadata> {
  const listing = readListing(await searchParams);
  return listingMetadata("/products", listing, listing.q ? `Search: ${listing.q}` : "All products", "Nutrition, supplements, Ayurvedic and wellness products, with ingredients, prices and country of origin.");
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const listing = readListing(await searchParams);
  const tabs = categoryTabs(await loadCategories());
  return (
    <div className="space-y-6">
      <Breadcrumbs crumbs={[{ name: "Home", path: "/" }, { name: "Products", path: "/products" }]} />
      <TitleBar as="h1">{listing.q ? `Results for “${listing.q}”` : "All products"}</TitleBar>
      <ProductList path="/products" listing={listing} tabs={tabs} />
    </div>
  );
}
