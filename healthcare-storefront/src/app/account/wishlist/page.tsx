import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { WishlistButton } from "@/components/product/wishlist-button";
import { api } from "@/lib/api/server";
import { required } from "../require";

export const metadata: Metadata = { title: "Your wishlist" };

/** The product list answers for at most this many products at a time. */
const AT_ONCE = 24;

async function loadProducts(ids: string[]) {
  const groups = Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, index) => ids.slice(index * AT_ONCE, (index + 1) * AT_ONCE));
  const answers = await Promise.all(groups.map((group) => required(api.GET("/v1/store/products", { params: { query: { ids: group.join(","), pageSize: AT_ONCE } } }))));
  return answers.flatMap(({ data }) => data);
}

export default async function WishlistPage() {
  const { data: ids } = await required(api.GET("/v1/store/wishlist"));
  const products = await loadProducts(ids);
  return (
    <>
      <h1 className="text-3xl font-extrabold">Your wishlist</h1>
      {products.length === 0 ? (
        <div className="space-y-2">
          <p className="text-muted">You have not saved any products yet. Press &ldquo;Save to wishlist&rdquo; on a product to keep it here.</p>
          <p><Link href="/products" className="inline-flex min-h-11 items-center font-semibold text-accent-text underline underline-offset-4">See all products</Link></p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {products.map((product, index) => (
            <li key={product.id} className="flex flex-col gap-3">
              <div className="grow"><ProductCard product={product} heading="h2" priority={index === 0} /></div>
              <WishlistButton productId={product.id} productName={product.name} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
