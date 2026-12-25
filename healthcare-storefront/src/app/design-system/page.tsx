import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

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
          <ProductCard href="#cards" name="Sample whey protein" brand="Sample brand" packSize="1 kg" pricePaise={219900} mrpPaise={249900} inStock />
          <ProductCard href="#cards" name="Sample herbal tablets" brand="Sample brand" packSize="60 tablets" pricePaise={34950} mrpPaise={34950} inStock ayurvedic />
          <ProductCard href="#cards" name="Sample multivitamin" brand="Sample brand" packSize="30 tablets" pricePaise={49900} mrpPaise={59900} inStock={false} />
        </div>
      </section>
    </div>
  );
}
