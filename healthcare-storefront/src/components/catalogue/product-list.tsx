import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductGrid } from "@/components/product-card";
import { TextLink } from "@/components/text-link";
import { api, load } from "@/lib/api/server";
import { countFilters, listingHref, type Category, type Listing } from "@/lib/catalogue";
import { Filters } from "./filters";
import { PageLinks } from "./page-links";

const PAGE_SIZE = 24;

type ProductListProps = { path: string; listing: Listing; /** The category being shown, or nothing for all products. */ category?: string; /** Categories to offer above the list. */ within: Category[] };

export async function ProductList({ path, listing, category, within }: ProductListProps) {
  const { page, sort, ...filters } = listing;
  const query = { ...filters, category };
  const [products, choices] = await Promise.all([
    load(api.GET("/v1/store/products", { params: { query: { ...query, sort, page, pageSize: PAGE_SIZE } } })),
    load(api.GET("/v1/store/product-filters", { params: { query } })),
  ]);
  if (!products || !choices) return null;
  const { total } = products.meta;
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > last) redirect(listingHref(path, { ...listing, page: last }));

  const counts = new Map(choices.categories.map(({ value, count }) => [value, count]));
  const categories = within.filter(({ slug }) => counts.has(slug));
  const filtered = countFilters(listing) > 0;
  return (
    <div className="space-y-6">
      {categories.length > 0 && (
        <nav aria-label="Categories">
          <ul className="flex flex-wrap gap-2">
            {categories.map(({ slug, name }) => (
              <li key={slug}>
                <Link href={listingHref(`/categories/${slug}`, { ...listing, page: 1 })} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-control bg-surface px-4 font-semibold hover:bg-raised">
                  {name} <span className="font-normal text-muted">({counts.get(slug)})</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[16rem_1fr]">
        <Filters path={path} listing={listing} choices={choices} />
        <section aria-labelledby="results" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h2 id="results" className="font-semibold">{total === 1 ? "1 product" : `${total} products`}</h2>
            {filtered && <TextLink href={listingHref(path, { q: listing.q, sort, page: 1 })}>Clear filters</TextLink>}
          </div>
          {total > 0 ? <ProductGrid products={products.data} priority /> : (
            <div className="space-y-3 rounded-2xl border border-line bg-surface p-6">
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
