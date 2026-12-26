import Link from "next/link";
import { pageNumbers } from "@/lib/catalogue";

const link = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl px-3 font-semibold hover:bg-raised";

export function PageLinks({ page, last, hrefFor }: { page: number; last: number; hrefFor: (page: number) => string }) {
  if (last <= 1) return null;
  return (
    <nav aria-label="Pages">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        {page > 1 && <li><Link href={hrefFor(page - 1)} rel="prev" className={link}>Previous</Link></li>}
        {pageNumbers(page, last).map((number, index) => (
          <li key={number ?? `gap-${index}`}>
            {number === null ? <span aria-hidden>…</span> : (
              <Link href={hrefFor(number)} aria-label={`Page ${number}`} aria-current={number === page ? "page" : undefined} className={`${link} aria-[current=page]:border aria-[current=page]:border-accent aria-[current=page]:text-accent-text`}>{number}</Link>
            )}
          </li>
        ))}
        {page < last && <li><Link href={hrefFor(page + 1)} rel="next" className={link}>Next</Link></li>}
      </ul>
    </nav>
  );
}
