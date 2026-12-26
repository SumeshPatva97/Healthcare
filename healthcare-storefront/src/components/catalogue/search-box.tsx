import { Search } from "lucide-react";
import { useId } from "react";

/** A plain form, so it works before and without JavaScript. */
export function SearchBox({ className = "", label }: { className?: string; /** Tells two search boxes on one page apart. */ label?: string }) {
  const id = useId();
  return (
    <form action="/products" role="search" aria-label={label} className={`flex ${className}`}>
      <label htmlFor={id} className="sr-only">Search products</label>
      <input id={id} type="search" name="q" required maxLength={100} placeholder="Search products" className="min-h-11 w-full min-w-0 rounded-l-full border border-control bg-surface pr-3 pl-5 text-ink placeholder:text-muted" />
      <button type="submit" className="inline-flex size-11 shrink-0 items-center justify-center rounded-r-full border border-l-0 border-control bg-surface hover:bg-raised">
        <Search aria-hidden className="size-5" />
        <span className="sr-only">Search</span>
      </button>
    </form>
  );
}
