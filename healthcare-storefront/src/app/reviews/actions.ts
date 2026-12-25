"use server";

import { loadReviews, type ReviewPage } from "@/components/product/review-data";
import { change } from "@/lib/api/change";
import { optionalFrom, textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";

export async function sendReview(slug: string, _state: FormState, form: FormData): Promise<FormState> {
  const body = { rating: Number(textFrom(form, "rating")), title: optionalFrom(form, "title"), text: textFrom(form, "text"), authorName: optionalFrom(form, "authorName") };
  return change(form, () => api.POST("/v1/store/products/{slug}/reviews", { params: { path: { slug } }, body }), "Thank you. We will check your review before it is shown.");
}

/** Another page of reviews. As a form action, it also works before or without JavaScript. */
export async function showReviews(slug: string, current: ReviewPage, form: FormData): Promise<ReviewPage> {
  const next = await loadReviews(slug, Number(textFrom(form, "page")) || 1);
  if (!next) return { ...current, message: "These reviews could not be loaded. Please try again." };
  return { reviews: next.reviews, page: next.page, pages: next.pages };
}
