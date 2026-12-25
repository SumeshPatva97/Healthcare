import { Stars } from "./review-stars";

type SummaryProps = { average: number; total: number; spread: { stars: number; count: number }[] };

export function ReviewSummary({ average, total, spread }: SummaryProps) {
  return (
    <div className="max-w-md space-y-4 rounded-2xl border border-line bg-surface p-5">
      <p className="text-lg"><Stars rating={average} /></p>
      <p className="text-muted">From {total} {total === 1 ? "review" : "reviews"}</p>
      <ul className="space-y-2">
        {spread.map(({ stars, count }) => (
          <li key={stars} className="grid grid-cols-[4rem_1fr_3rem] items-center gap-3">
            <span>{stars} {stars === 1 ? "star" : "stars"}</span>
            <svg aria-hidden className="h-2 w-full rounded-full bg-raised text-accent"><rect width={`${(count / total) * 100}%`} height="100%" fill="currentColor" /></svg>
            <span className="text-right tabular-nums">{count}<span className="sr-only"> {count === 1 ? "review" : "reviews"}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
