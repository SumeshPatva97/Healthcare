import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductGrid } from "@/components/product-card";
import { TextLink } from "@/components/text-link";
import { api, load } from "@/lib/api/server";
import { countFilters, listingHref, type Category, type Listing } from "@/lib/catalogue";
import { Filters } from "./filters";
import { PageLinks } from "./page-links";

const PAGE_SIZE = 24;

type ProductListProps = { path: string; listing: Listing; /** The category being shown, or nothing for all products. */ category?: string; /** The brand of a brand page. */ brand?: string; /** Categories to offer above the list, and the address with all of them. */ tabs?: { all: string; items: Category[] }; /** Text above the products. */ intro?: string | null };

export async function ProductList({ path, listing, category, brand, tabs, intro }: ProductListProps) {
  const { page, sort, ...filters } = listing;
  const query = { ...filters, category, brand: brand ?? filters.brand };
  const [products, choices] = await Promise.all([
    load(api.GET("/v1/store/products", { params: { query: { ...query, sort, page, pageSize: PAGE_SIZE } } })),
    load(api.GET("/v1/store/product-filters", { params: { query } })),
  ]);
  if (!products || !choices) return null;
  const { total } = products.meta;
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > last) redirect(listingHref(path, { ...listing, page: last }));

  const counts = new Map(choices.categories.map(({ value, count }) => [value, count]));
  const categories = (tabs?.items ?? []).filter(({ slug }) => counts.has(slug));
  const filtered = countFilters(listing) > 0;
  return (
    <div className="space-y-6">
      {tabs && categories.length > 0 && (
        <nav aria-label="Categories">
          <ul className="flex flex-wrap gap-2">
            {[{ href: tabs.all, name: "All", count: null }, ...categories.map(({ slug, name }) => ({ href: `/categories/${slug}`, name, count: counts.get(slug) }))].map(({ href, name, count }) => (
              <li key={href}>
                <Link href={listingHref(href, { ...listing, page: 1 })} aria-current={href === path ? "page" : undefined} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 font-semibold hover:border-gold aria-[current=page]:border-pop aria-[current=page]:bg-pop aria-[current=page]:text-on-pop">
                  {name}{count !== null && <span className="font-normal">({count})</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {intro && page === 1 && !listing.q && <p className="max-w-4xl whitespace-pre-line text-muted">{intro}</p>}
      <div className="space-y-6">
        <Filters path={path} listing={listing} choices={choices} fixedBrand={brand !== undefined} />
        <section aria-labelledby="results" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h2 id="results" className="font-semibold">{total === 1 ? "1 product" : `${total} products`}</h2>
            {filtered && <TextLink href={listingHref(path, { q: listing.q, sort, page: 1 })}>Clear filters</TextLink>}
          </div>
          {total > 0 ? <ProductGrid products={products.data} priority morph /> : (
            <div className="space-y-3 card p-6">
              <p className="text-lg font-bold">We found nothing here</p>
              <p className="text-muted">
                {filtered ? "No product fits all of these filters. Remove some of them and try again." : listing.q ? "Check the spelling, or search with fewer words." : "There are no products here yet."}
              </p>
              {(path !== "/products" || listing.q || filtered) && <TextLink href="/products">See all products</TextLink>}
            </div>
          )}
          <PageLinks page={page} last={last} hrefFor={(number) => listingHref(path, { ...listing, page: number })} />
        </section>
      </div>
    </div>
  );
}
