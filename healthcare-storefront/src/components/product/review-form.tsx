import { sendReview } from "@/app/reviews/actions";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge, type Tone } from "@/components/ui/badge";
import type { components } from "@/lib/api/schema";

type OwnReview = components["schemas"]["OwnReview"];
type ReviewFormProps = { slug: string; suggestedName: string; review: OwnReview | null };

const STATUS: Record<OwnReview["status"], { label: string; tone: Tone; meaning: string }> = {
  PENDING: { label: "Being checked", tone: "warning", meaning: "We will show your review after we have checked it." },
  APPROVED: { label: "Published", tone: "success", meaning: "Everyone can see your review. If you change it, it is hidden until we have checked it again." },
  REJECTED: { label: "Not published", tone: "danger", meaning: "We could not publish your review. You can change it and send it again." },
};
const RATINGS = [
  { value: "", label: "Choose" },
  { value: "5", label: "5 stars, very good" },
  { value: "4", label: "4 stars, good" },
  { value: "3", label: "3 stars, okay" },
  { value: "2", label: "2 stars, poor" },
  { value: "1", label: "1 star, very poor" },
];

/** Shown only to customers who may review this product. */
export function ReviewForm({ slug, suggestedName, review }: ReviewFormProps) {
  const status = review && STATUS[review.status];
  return (
    <section aria-labelledby="your-review" className="max-w-2xl space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <h3 id="your-review" className="text-xl font-bold">{review ? "Your review" : "Write a review"}</h3>
      {status && <p><Badge tone={status.tone}>{status.label}</Badge> <span className="text-muted">{status.meaning}</span></p>}
      <ActionForm action={sendReview.bind(null, slug)} submitLabel={review ? "Send changed review" : "Send review"}>
        <FormSelect label="Your rating" name="rating" required defaultValue={review ? String(review.rating) : ""} options={RATINGS} />
        <FormField label="Title" name="title" maxLength={120} defaultValue={review?.title ?? ""} />
        <FormTextArea label="Your review" name="text" required rows={5} maxLength={2000} defaultValue={review?.text} hint="Tell others how the product was for you. We cannot publish reviews that say it treats or cures an illness." />
        <FormField label="Name to show" name="authorName" required maxLength={60} autoComplete="given-name" defaultValue={review?.authorName ?? suggestedName} hint="Everyone can see this name." />
      </ActionForm>
    </section>
  );
}
