import { Star } from "lucide-react";

export function Rating({ rating: { average, count } }: { rating: { average: number; count: number } }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted">
      <Star aria-hidden className="size-4 fill-current text-warning" />
      <span><span className="font-semibold text-ink">{average}</span> out of 5 ({count} {count === 1 ? "review" : "reviews"})</span>
    </span>
  );
}
