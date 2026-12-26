import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { replyToComplaint, sendComplaint } from "@/app/complaints/actions";
import { ComplaintView } from "@/app/complaints/complaint-view";
import type { Complaint } from "@/app/complaints/labels";

const { POST, redirect } = vi.hoisted(() => ({ POST: vi.fn(), redirect: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/api/server", () => ({ api: { POST } }));

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const answer = (status: number, body: object) => POST.mockResolvedValue({ ...body, response: new Response(null, { status }) });
beforeEach(() => vi.resetAllMocks());

describe("sending a complaint", () => {
  it("takes a guest to the page with the key, and a customer to the account", async () => {
    answer(201, { data: { id: "c1", number: "HC-1", key: "a+b" } });
    await sendComplaint({}, form({ category: "ORDER", phone: " ", website: "" }));
    expect(redirect).toHaveBeenLastCalledWith("/complaints/c1?key=a%2Bb&sent=yes");
    expect(POST.mock.lastCall?.[1].body).toMatchObject({ phone: null, orderNumber: null });
    answer(201, { data: { id: "c2", number: "HC-2", key: null } });
    await sendComplaint({}, form({ category: "ORDER" }));
    expect(redirect).toHaveBeenLastCalledWith("/account/complaints/c2?sent=yes");
  });

  it("stays on the form with what was typed when something is wrong", async () => {
    answer(400, { error: { error: { code: "VALIDATION_FAILED", message: "Some details need correcting.", fields: [{ path: "email", message: "Enter a valid email address." }] } } });
    expect(await sendComplaint({}, form({ subject: "Late", email: "x" }))).toMatchObject({ fields: { email: "Enter a valid email address." }, values: { subject: "Late" } });
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("the complaint page", () => {
  const complaint: Complaint = {
    id: "c1", number: "HC-1", category: "DELIVERY", status: "RESOLVED", subject: "Late parcel", createdAt: "2026-12-01T10:00:00.000Z", acknowledgeBy: "2026-12-03T10:00:00.000Z", resolveBy: "2027-01-01T10:00:00.000Z",
    acknowledgedAt: "2026-12-02T10:00:00.000Z", resolvedAt: "2026-12-04T10:00:00.000Z", order: null,
    messages: [{ fromTeam: false, body: "Where is it?", createdAt: "2026-12-01T10:00:00.000Z" }, { fromTeam: true, body: "It has arrived.", createdAt: "2026-12-04T10:00:00.000Z" }],
  };

  it("links the order only for a customer, because a guest has no account to open it in", () => {
    const about = { ...complaint, order: { id: "o1", number: "HE-1" } };
    const { unmount } = render(<ComplaintView complaint={about} accessKey="secret" justSent={false} />);
    expect(screen.getByText(/HE-1/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "HE-1" })).toBeNull();
    unmount();
    render(<ComplaintView complaint={about} justSent={false} />);
    expect(screen.getByRole("link", { name: "HE-1" })).toHaveAttribute("href", "/account/orders/o1");
  });

  it("offers a reply that opens a settled complaint again, and sends a guest's key with it", async () => {
    render(<ComplaintView complaint={complaint} accessKey="secret" justSent={false} />);
    expect(screen.getByText(/we will open the complaint again/)).toBeInTheDocument();
    expect(screen.queryByText(/We will settle this by/)).toBeNull();
    answer(201, { data: complaint });
    await replyToComplaint({}, new FormData(screen.getByRole("button", { name: "Send reply" }).closest("form")!));
    expect(POST.mock.lastCall?.[1].params).toEqual({ path: { id: "c1" }, query: { key: "secret" } });
  });
});
