import Link from "next/link";
import { AVAILABILITY, type Variant } from "@/lib/catalogue";

/** Each variant has its own address, so a choice can be shared and works without JavaScript. */
export function VariantChoice({ slug, variants, chosen }: { slug: string; variants: Variant[]; chosen: string }) {
  if (variants.length < 2) return null;
  return (
    <nav aria-labelledby="options" className="space-y-2">
      <p id="options" className="font-semibold">Options</p>
      <ul className="flex flex-wrap gap-2">
        {variants.map(({ id, sku, name, availability }) => (
          <li key={id}>
            <Link
              href={`/products/${slug}?variant=${encodeURIComponent(sku)}`}
              replace
              scroll={false}
              aria-current={id === chosen ? "true" : undefined}
              className="inline-flex min-h-11 flex-col justify-center rounded-xl border border-control bg-surface px-4 py-1 font-semibold hover:bg-raised aria-[current=true]:border-accent aria-[current=true]:ring-1 aria-[current=true]:ring-accent"
            >
              {name}
              {availability === "OUT_OF_STOCK" && <span className="text-sm font-normal text-muted">{AVAILABILITY[availability].label}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
