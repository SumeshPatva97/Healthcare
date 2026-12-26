import { showReviews } from "@/app/reviews/actions";
import { loadOwnReview, loadReviews } from "./review-data";
import { ReviewForm } from "./review-form";
import { ReviewList } from "./review-list";
import { ReviewSummary } from "./review-summary";

/** Approved reviews of a product, and a form for people who bought it. */
export async function ProductReviews({ slug }: { slug: string }) {
  const [found, own] = await Promise.all([loadReviews(slug), loadOwnReview(slug)]);
  return (
    <section aria-labelledby="reviews" className="space-y-6">
      <h2 id="reviews" className="text-2xl font-extrabold tracking-tight">Reviews</h2>
      {!found && <p className="text-muted">Reviews cannot be shown right now. Please try again later.</p>}
      {found && found.average === null && <p className="text-muted">There are no reviews yet.</p>}
      {found && found.average !== null && (
        <>
          <ReviewSummary average={found.average} total={found.total} spread={found.spread} />
          {/* A new key starts from the first page again when a review was added or hidden. */}
          <ReviewList key={found.total} first={{ reviews: found.reviews, page: found.page, pages: found.pages }} action={showReviews.bind(null, slug)} />
        </>
      )}
      {own?.canWrite ? <ReviewForm slug={slug} suggestedName={own.suggestedName} review={own.review} /> : <p className="text-sm text-muted">Only customers who have received this product can review it.</p>}
    </section>
  );
}
