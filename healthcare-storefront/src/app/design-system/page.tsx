import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ProductCardData } from "@/lib/catalogue";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

const price = { mrpPaise: 249900, pricePaise: 219900, beforeDiscountPaise: 219900, taxIncluded: true, taxRateBasisPoints: 1800, minQuantity: 1, multiple: 1, breaks: [] };
const sample = { slug: "sample", brand: "Sample brand", herbal: false, summary: null, image: null, netQuantity: "1 kg", variantCount: 1, variantId: null, from: price, availability: "IN_STOCK", rating: null } as const;
const samples: ProductCardData[] = [
  { ...sample, id: "1", name: "Sample whey protein", rating: { average: 4.5, count: 12 } },
  { ...sample, id: "2", name: "Sample herbal tablets", herbal: true, netQuantity: "60 tablets", from: { ...price, mrpPaise: 34950, pricePaise: 34950 } },
  { ...sample, id: "3", name: "Sample multivitamin", variantCount: 3, availability: "OUT_OF_STOCK" },
  { ...sample, id: "4", name: "Sample business price", from: { ...price, taxIncluded: false, pricePaise: 150000, beforeDiscountPaise: 165000, minQuantity: 12 } },
];

/** Component preview for development. It is not available in production. */
export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="space-y-12">
      <header>
        <h1 className="text-3xl font-extrabold">Design system</h1>
        <p className="mt-2 text-muted">Every product below is an invented sample.</p>
      </header>
      <section aria-labelledby="buttons" className="space-y-4">
        <h2 id="buttons" className="text-xl font-bold">Buttons</h2>
        <div className="flex flex-wrap gap-3">
          <Button>Add to cart</Button>
          <Button variant="secondary">View details</Button>
          <Button variant="danger">Remove</Button>
          <Button loading>Saving</Button>
        </div>
      </section>
      <section aria-labelledby="badges" className="space-y-4">
        <h2 id="badges" className="text-xl font-bold">Labels</h2>
        <div className="flex flex-wrap gap-3">
          <Badge>Draft</Badge>
          <Badge tone="herbal">Ayurvedic</Badge>
          <Badge tone="success">In stock</Badge>
          <Badge tone="warning">Low stock</Badge>
          <Badge tone="danger">Expired</Badge>
        </div>
      </section>
      <section aria-labelledby="cards" className="space-y-4">
        <h2 id="cards" className="text-xl font-bold">Product cards</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {samples.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      </section>
    </div>
  );
}
