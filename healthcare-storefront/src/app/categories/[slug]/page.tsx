import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { ProductList } from "@/components/catalogue/product-list";
import { TitleBar } from "@/components/title-bar";
import { categoryTabs, categoryTrail, readListing } from "@/lib/catalogue";
import { loadCategories } from "@/lib/catalogue-public";
import { listingMetadata, shorten } from "@/lib/catalogue-seo";
import { leaveFor } from "@/lib/content";

async function find(slug: string) {
  const categories = await loadCategories();
  const trail = categoryTrail(categories, slug);
  const category = trail.at(-1) ?? (await leaveFor(`/categories/${slug}`));
  return { category, trail, tabs: categoryTabs(categories, category) };
}

export async function generateMetadata({ params, searchParams }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { category } = await find((await params).slug);
  return listingMetadata(`/categories/${category.slug}`, readListing(await searchParams), category.name, shorten(category.description) ?? `${category.name} products, with ingredients, prices and country of origin.`);
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/categories/[slug]">) {
  const { category, trail, tabs } = await find((await params).slug);
  const listing = readListing(await searchParams);
  const crumbs = [{ name: "Home", path: "/" }, { name: "Products", path: "/products" }, ...trail.map(({ name, slug }) => ({ name, path: `/categories/${slug}` }))];
  return (
    <div className="space-y-6">
      <Breadcrumbs crumbs={crumbs} />
      <TitleBar as="h1">{listing.q ? `Results for “${listing.q}” in ${category.name}` : category.name}</TitleBar>
      <ProductList path={`/categories/${category.slug}`} listing={listing} category={category.slug} tabs={tabs} intro={category.description} />
    </div>
  );
}
