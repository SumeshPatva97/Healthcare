import { Star } from "lucide-react";

/** The stars are decoration. The words beside them carry the rating. */
export function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span aria-hidden className="inline-flex text-accent-text">
        {[1, 2, 3, 4, 5].map((star) => <Star key={star} className={`size-5 ${star <= Math.round(rating) ? "fill-current" : ""}`} />)}
      </span>
      <span className="font-semibold">{rating} out of 5 stars</span>
    </span>
  );
}
