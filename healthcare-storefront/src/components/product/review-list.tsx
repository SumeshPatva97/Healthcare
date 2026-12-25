"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/labels";
import type { ReviewPage } from "./review-data";
import { Stars } from "./review-stars";

type ReviewListProps = { first: ReviewPage; action: (current: ReviewPage, form: FormData) => Promise<ReviewPage> };

export function ReviewList({ first, action }: ReviewListProps) {
  const [{ reviews, page, pages, message }, show, pending] = useActionState(action, first);
  const list = useRef<HTMLUListElement>(null);
  const lastPage = useRef(first.page);

  // The pressed button may be gone on the new page, so the keyboard moves to the new reviews.
  useEffect(() => {
    if (page !== lastPage.current) list.current?.focus();
    lastPage.current = page;
  }, [page]);

  const turn = (label: string, target: number) => <Button type="submit" variant="secondary" name="page" value={target} disabled={pending} aria-label={`${label} reviews`}>{label}</Button>;
  return (
    <div className="space-y-5">
      <ul ref={list} tabIndex={-1} aria-label={pages > 1 ? `Reviews, page ${page} of ${pages}` : "Reviews"} className="divide-y divide-line">
        {reviews.map((review) => (
          <li key={review.id} className="space-y-2 py-5 first:pt-0">
            <Stars rating={review.rating} />
            {review.title && <h3 className="font-bold break-words">{review.title}</h3>}
            <p className="max-w-2xl whitespace-pre-line break-words">{review.text}</p>
            <p className="text-sm break-words text-muted">{review.authorName}, {formatDate(review.createdAt)}</p>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <form action={show} aria-label="More reviews" className="flex flex-wrap items-center gap-4">
          {page > 1 && turn("Previous", page - 1)}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && turn("Next", page + 1)}
        </form>
      )}
      <p role="status" className={message ? "text-danger" : "sr-only"}>{message}</p>
    </div>
  );
}
