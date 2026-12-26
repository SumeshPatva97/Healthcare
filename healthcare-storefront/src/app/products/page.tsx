import type { Metadata } from "next";
import { ProductList } from "@/components/catalogue/product-list";
import { readListing } from "@/lib/catalogue";
import { loadCategories } from "@/lib/catalogue-public";
import { listingMetadata } from "@/lib/catalogue-seo";

export async function generateMetadata({ searchParams }: PageProps<"/products">): Promise<Metadata> {
  const listing = readListing(await searchParams);
  return listingMetadata("/products", listing, listing.q ? `Search: ${listing.q}` : "All products", "Nutrition, supplements, Ayurvedic and wellness products, with ingredients, prices and country of origin.");
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const listing = readListing(await searchParams);
  const top = (await loadCategories()).filter(({ parentId }) => !parentId);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold tracking-tight break-words">{listing.q ? `Results for “${listing.q}”` : "All products"}</h1>
      <ProductList path="/products" listing={listing} within={top} />
    </div>
  );
}
