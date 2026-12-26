import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/catalogue/breadcrumbs";
import { loadBrands } from "@/lib/catalogue-public";
import { siteUrl } from "@/lib/catalogue-seo";

export const metadata: Metadata = { title: "Brands", description: "All brands in our store, with their products.", alternates: { canonical: siteUrl("/brands") } };

export default async function BrandsPage() {
  const brands = await loadBrands();
  return (
    <div className="space-y-8">
      <Breadcrumbs crumbs={[{ name: "Home", path: "/" }, { name: "Brands", path: "/brands" }]} />
      <h1 className="headline text-5xl sm:text-7xl">Brands</h1>
      {brands.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {brands.map(({ name, value, count }) => (
            <li key={value} data-reveal>
              <Link href={`/brands/${value}`} className="card group flex h-full min-h-44 flex-col justify-between p-6 transition-colors hover:border-gold">
                <span className="headline text-4xl break-words transition-transform duration-300 group-hover:translate-x-1">{name}</span>
                <span className="text-muted">{count} {count === 1 ? "product" : "products"}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">There are no brands here yet.</p>}
    </div>
  );
}
