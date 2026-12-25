import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatPaise } from "@/lib/money";

export type ProductCardProps = {
  href: string;
  name: string;
  brand: string;
  packSize: string;
  pricePaise: number;
  mrpPaise: number;
  inStock: boolean;
  ayurvedic?: boolean;
};

export function ProductCard({ href, name, brand, packSize, pricePaise, mrpPaise, inStock, ayurvedic }: ProductCardProps) {
  return (
    <article className="relative flex flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-control">
      {/* Labels sit on the image area, so names and prices line up across cards. */}
      <div className="mb-4 flex aspect-square flex-wrap content-start gap-2 rounded-xl bg-raised p-2">
        {ayurvedic && <Badge tone="herbal">Ayurvedic</Badge>}
        {!inStock && <Badge tone="warning">Out of stock</Badge>}
      </div>
      <p className="text-sm text-muted">{brand}</p>
      <h3 className="font-bold">
        <Link href={href} className="after:absolute after:inset-0 after:rounded-2xl">
          {name}
        </Link>
      </h3>
      <p className="text-sm text-muted">{packSize}</p>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="text-lg font-extrabold">{formatPaise(pricePaise)}</span>
        {mrpPaise > pricePaise && (
          <span className="text-sm text-muted">
            MRP <s>{formatPaise(mrpPaise)}</s>
          </span>
        )}
      </p>
    </article>
  );
}
