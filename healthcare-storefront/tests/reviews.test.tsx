import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductReviews } from "@/components/product/product-reviews";

const { GET, POST } = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/api/server", () => ({ api: { GET, POST } }));

const ok = <T,>(data: T) => ({ data, response: new Response(null, { status: 200 }) });
const refused = (status: number) => ({ error: {}, response: new Response(null, { status }) });
const review = (number: number) => ({ id: `r${number}`, authorName: "Asha", rating: 4, title: null, text: `Review ${number}`, createdAt: "2026-12-01T10:00:00.000Z" });
const pageOf = (page: number, total: number) => ({
  data: total ? [review(page)] : [], meta: { page, pageSize: 1, total }, average: total ? 4.3 : null,
  spread: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: stars === 4 ? total : 0 })),
});

/** `own` is the answer about the logged-in customer. */
function answer({ total = 0, own = refused(401) }: { total?: number; own?: object }) {
  GET.mockImplementation(async (path: string, { params }: { params: { query?: { page: number } } }) => (path.endsWith("/my-review") ? own : ok(pageOf(params.query?.page ?? 1, total))));
}
const show = async () => render(await ProductReviews({ slug: "whey" }));
const NOTE = "Only customers who have received this product can review it.";
const canWrite = (value: object | null) => ok({ canWrite: true, suggestedName: "Asha", review: value });

beforeEach(() => vi.resetAllMocks());

describe("ProductReviews", () => {
  it("states the average and the spread in words", async () => {
    answer({ total: 2 });
    await show();
    expect(screen.getByRole("heading", { level: 2, name: "Reviews" })).toBeInTheDocument();
    expect(screen.getByText("4.3 out of 5 stars")).toBeInTheDocument();
    expect(screen.getByText("4 stars").closest("li")).toHaveTextContent("4 stars2 reviews");
  });

  it("offers the form only to customers who may write", async () => {
    answer({});
    const { unmount } = await show();
    expect(screen.getByText("There are no reviews yet.")).toBeInTheDocument();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    unmount();
    answer({ own: ok({ canWrite: false, suggestedName: "Asha", review: null }) });
    const second = await show();
    expect(screen.queryByRole("button")).toBeNull();
    second.unmount();
    answer({ own: canWrite(null) });
    await show();
    expect(screen.getByRole("button", { name: "Send review" })).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("does not break the page when the API fails", async () => {
    GET.mockRejectedValue(new Error("ECONNREFUSED"));
    const { unmount } = await show();
    expect(screen.getByText(/cannot be shown right now/)).toBeInTheDocument();
    unmount();
    GET.mockResolvedValue(refused(500));
    await show();
    expect(screen.getByText(/cannot be shown right now/)).toBeInTheDocument();
  });

  it("turns pages, moves the keyboard to the new reviews and survives a failure", async () => {
    answer({ total: 2 });
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Next reviews" }));
    expect(await screen.findByText("Review 2")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Reviews, page 2 of 2" });
    await waitFor(() => expect(list).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Next reviews" })).toBeNull();
    GET.mockRejectedValue(new Error("offline"));
    await userEvent.click(screen.getByRole("button", { name: "Previous reviews" }));
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(within(list).getByText("Review 2")).toBeInTheDocument();
  });

  it("fills in the earlier review, says where it stands and sends the change", async () => {
    answer({ own: canWrite({ authorName: "A. R.", rating: 2, title: null, text: "Too sweet", status: "REJECTED" }) });
    POST.mockResolvedValue(ok({}));
    await show();
    expect(screen.getByText("Not published")).toBeInTheDocument();
    expect(screen.getByLabelText("Your rating")).toHaveValue("2");
    expect(screen.getByLabelText("Name to show")).toHaveValue("A. R.");
    await userEvent.selectOptions(screen.getByLabelText("Your rating"), "3");
    await userEvent.click(screen.getByRole("button", { name: "Send changed review" }));
    expect(await screen.findByText(/We will check your review/)).toBeInTheDocument();
    expect(POST).toHaveBeenCalledWith("/v1/store/products/{slug}/reviews", { params: { path: { slug: "whey" } }, body: { rating: 3, title: null, text: "Too sweet", authorName: "A. R." } });
  });
});
