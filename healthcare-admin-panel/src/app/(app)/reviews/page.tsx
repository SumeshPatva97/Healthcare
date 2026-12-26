import type { Metadata } from "next";
import { ActionForm, FormTextArea } from "@/components/ui/action-form";
import { Badge, type Tone } from "@/components/ui/badge";
import { ListFilters, NoAccess, Pager, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { approveReview, rejectReview } from "./actions";

export const metadata: Metadata = { title: "Reviews" };

const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
const reviewStatus: Record<(typeof STATUSES)[number], { label: string; tone: Tone }> = {
  PENDING: { label: "Waiting for a decision", tone: "warning" },
  APPROVED: { label: "Published", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
};

export default async function ReviewsPage({ searchParams }: PageProps<"/reviews">) {
  const [session, query] = [await requireSession(), listQuery(await searchParams, STATUSES)];
  const result = await load(api.GET("/v1/admin/reviews", { params: { query } }));
  if (!result) return <NoAccess />;
  const canDecide = session.permissions.includes("reviews:approve");
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Reviews</PageTitle>
      <p className="text-muted">Customers see a review only after it is approved. Reviews waiting for a decision come first.</p>
      <p className="rounded-2xl border border-line bg-raised p-5">
        <strong>Reject every review that says a product treats, cures or prevents a disease, or promises a result.</strong> Also reject reviews that show private details, such as a phone number or an address. A low rating is not a reason to reject.
      </p>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by product, name or words in the review" statuses={STATUSES.map((value) => ({ value, label: reviewStatus[value].label }))} />
      {result.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No reviews here.</p>}
      {result.data.map((review) => {
        const about = <><input type="hidden" name="id" value={review.id} /><input type="hidden" name="updatedAt" value={review.updatedAt} /></>;
        const { label, tone } = reviewStatus[review.status];
        return (
          <Panel key={review.id} title={review.product.name}>
            <p className="flex flex-wrap items-center gap-3"><Badge tone={tone}>{label}</Badge> <span className="font-semibold">{review.rating} out of 5 stars</span></p>
            <div className="space-y-2">
              {review.title && <h3 className="font-bold break-words">{review.title}</h3>}
              <p className="whitespace-pre-line break-words">{review.text}</p>
              <p className="text-sm break-words text-muted">Shown as {review.authorName}, written {formatDate(review.createdAt)}</p>
            </div>
            {review.moderatedAt && <p className="text-sm text-muted">{label} by {review.moderator ?? "a former employee"}, {formatDateTime(review.moderatedAt)}{review.note && `. Reason: ${review.note}`}</p>}
            {canDecide && review.status !== "APPROVED" && <ActionForm action={approveReview} submitLabel="Approve" className="space-y-2">{about}</ActionForm>}
            {canDecide && review.status !== "REJECTED" && (
              <details>
                <summary className="min-h-11 cursor-pointer rounded-xl py-2 font-semibold">{review.status === "APPROVED" ? "Take down" : "Reject"}<span className="sr-only"> the review of {review.product.name}</span></summary>
                <ActionForm action={rejectReview} submitLabel={review.status === "APPROVED" ? "Take down" : "Reject"} variant="danger" className="space-y-4 pt-3">
                  {about}
                  <FormTextArea label="Reason, for staff only" name="note" required maxLength={500} />
                </ActionForm>
              </details>
            )}
          </Panel>
        );
      })}
      <Pager meta={result.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
