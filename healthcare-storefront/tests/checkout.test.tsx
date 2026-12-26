import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm, QuoteForm } from "@/components/checkout/checkout-form";
import type { CheckoutPreview } from "@/lib/checkout";
import type { Address } from "@/lib/labels";

const { POST, redirect, refresh } = vi.hoisted(() => ({ POST: vi.fn(), redirect: vi.fn(), refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/api/server", () => ({ api: { POST } }));

const answer = (data: unknown, status = 200) => ({ data, response: new Response(null, { status }) });
const refusal = (status: number, error: object) => ({ error: { error }, response: new Response(null, { status }) });
const previewWith = (totalPaise: number, codReason: string | null = null): CheckoutPreview => ({
  cart: {
    lines: [{ variantId: "v1", product: { name: "Whey", slug: "whey" }, name: "1 kg", sku: "W1", image: null, quantity: 1, minQuantity: 1, multiple: 1, unitPricePaise: totalPaise, beforeDiscountPaise: totalPaise, mrpPaise: totalPaise, linePaise: totalPaise, problem: null }],
    count: 1, coupon: null, freeShippingFromPaise: null, needsQuote: false, ready: true,
    totals: { taxIncluded: true, subtotalPaise: totalPaise, couponPaise: 0, shippingPaise: 0, taxPaise: 0, totalPaise },
  },
  delivery: null,
  methods: [{ method: "ONLINE", allowed: true, reason: null }, { method: "COD", allowed: !codReason, reason: codReason }],
  returnDays: 7,
});
/** Answers the order and, separately, the new preview. */
const respond = (order: object, preview = previewWith(500_00)) => POST.mockImplementation(async (path: string) => (path.endsWith("/preview") ? answer(preview) : order));
const sentOrder = () => POST.mock.calls.find(([path]) => path === "/v1/store/orders")?.[1].body;

const home: Address = { id: "a1", name: "Asha", phone: "+919800000001", line1: "1 Hill Road", line2: null, city: "Pune", stateCode: "27", pincode: "411001", isDefault: true };
const work: Address = { ...home, id: "a2", line1: "9 Mill Lane", isDefault: false };
const guest = { preview: previewWith(500_00), idempotencyKey: "key-1", contact: null, addresses: [] };
const customer = { ...guest, contact: { email: "asha@example.in", phone: "+919800000001" }, addresses: [home, work], chosen: home };
const delivery = () => within(screen.getByRole("region", { name: "Delivery address" }));
const place = () => userEvent.click(screen.getByRole("button", { name: "Place order" }));

beforeEach(() => vi.resetAllMocks());

describe("CheckoutForm", () => {
  it("puts errors beside the fields and keeps what was typed and chosen", async () => {
    respond(refusal(400, { code: "VALIDATION_FAILED", message: "Some details need correcting.", fields: [{ path: "shipping.pincode", message: "Enter a 6-digit PIN code." }, { path: "acceptTerms", message: "Accept the terms to place the order." }] }));
    render(<CheckoutForm {...guest} />);
    await userEvent.type(screen.getByLabelText("Email"), "ravi@example.in");
    await userEvent.type(screen.getByLabelText("Your mobile number"), "9800000002");
    await userEvent.type(delivery().getByLabelText("PIN code"), "41");
    await userEvent.selectOptions(delivery().getByLabelText("State"), "27");
    await userEvent.click(screen.getByRole("radio", { name: /Cash on delivery/ }));
    await place();

    const pin = await delivery().findByLabelText("PIN code");
    await waitFor(() => expect(pin).toHaveFocus());
    expect(pin).toHaveAccessibleDescription("Enter a 6-digit PIN code.");
    expect(pin).toHaveValue("41");
    expect(screen.getByLabelText("Email")).toHaveValue("ravi@example.in");
    expect(delivery().getByLabelText("State")).toHaveValue("27");
    expect(screen.getByRole("radio", { name: /Cash on delivery/ })).toBeChecked();
    expect(screen.getByText("Accept the terms to place the order.")).toBeInTheDocument();
    expect(sentOrder()).toMatchObject({ billing: null, paymentMethod: "COD", acceptTerms: false, expectedTotalPaise: 500_00, shipping: { phone: "9800000002", pincode: "41" } });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("shows a changed total and asks again, with the same key", async () => {
    respond(refusal(409, { code: "CONFLICT", message: "The total has changed." }), previewWith(550_00));
    render(<CheckoutForm {...customer} />);
    await place();
    expect(await screen.findByText(/The total is now ₹550/)).toBeInTheDocument();
    POST.mockClear();
    await place();
    await waitFor(() => expect(sentOrder()).toMatchObject({ expectedTotalPaise: 550_00, idempotencyKey: "key-1" }));
  });

  it("explains an empty cart, for example after the login has ended, and keeps the form", async () => {
    const empty = previewWith(0);
    respond(refusal(409, { code: "CONFLICT", message: "Your cart is empty." }), { ...empty, cart: { ...empty.cart, lines: [], ready: false } });
    render(<CheckoutForm {...customer} />);
    await userEvent.type(screen.getByLabelText(/Note for us/), "Ring twice");
    await place();
    expect(await screen.findByText(/you have been logged out/)).toBeInTheDocument();
    expect(screen.queryByText(/The total is now/)).toBeNull();
    expect(screen.getByLabelText(/Note for us/)).toHaveValue("Ring twice");
  });

  it("moves to the ways to pay when the chosen one is refused", async () => {
    respond(refusal(400, { code: "VALIDATION_FAILED", message: "Check this.", fields: [{ path: "paymentMethod", message: "Choose another way to pay." }] }));
    render(<CheckoutForm {...customer} />);
    await place();
    await waitFor(() => expect(screen.getByRole("radio", { name: /Pay online/ })).toHaveFocus());
    expect(screen.getByRole("group", { name: "How do you want to pay?" })).toHaveAccessibleDescription("Choose another way to pay.");
  });

  it("only recalculates with Update total, and gives the reason when a way to pay is not allowed", async () => {
    respond({}, { ...previewWith(2500_00, "Cash on delivery is available up to ₹2,000."), delivery: { status: "NOT_DELIVERABLE", minDays: null, maxDays: null } });
    render(<CheckoutForm {...customer} />);
    await userEvent.click(screen.getByRole("radio", { name: /Cash on delivery/ }));
    await userEvent.click(screen.getByRole("button", { name: "Update total" }));
    expect(await screen.findByText(/we do not deliver to this PIN code/)).toBeInTheDocument();
    const cash = screen.getByRole("radio", { name: /available up to ₹2,000/ });
    expect(cash).toBeDisabled();
    expect(cash).not.toBeChecked();
    expect(POST).toHaveBeenCalledExactlyOnceWith("/v1/store/checkout/preview", { body: { pincode: "411001", paymentMethod: "COD" } });
  });

  it("does not carry a typed address over to another saved one", async () => {
    respond(refusal(400, { code: "VALIDATION_FAILED", message: "Check this.", fields: [] }));
    const { rerender } = render(<CheckoutForm {...customer} />);
    const street = () => delivery().getByLabelText("Address");
    await userEvent.clear(street());
    await userEvent.type(street(), "2 New Street");
    await place();
    expect(await screen.findByText("Check this.")).toBeInTheDocument();
    expect(street()).toHaveValue("2 New Street");
    rerender(<CheckoutForm {...customer} chosen={work} />);
    expect(street()).toHaveValue("9 Mill Lane");
  });

  it.each([
    [{ key: "secret", window: { provider: "local", providerOrderId: "p1" } }, "/orders/o1/pay?key=secret"],
    [{ key: "secret", window: null }, "/orders/o1?key=secret"],
    [{ key: null, window: null }, "/account/orders/o1"],
  ])("goes on after placing the order (%o)", async (result, path) => {
    respond(answer({ id: "o1", ...result }, 201));
    render(<CheckoutForm {...customer} />);
    await place();
    await waitFor(() => expect(redirect).toHaveBeenCalledWith(path));
    expect(refresh).toHaveBeenCalled();
  });
});

describe("QuoteForm", () => {
  it("asks for a quote with the account's number when the address has none", async () => {
    POST.mockResolvedValue(answer({ id: "q1" }, 201));
    render(<QuoteForm {...customer} addresses={[]} chosen={undefined} />);
    await userEvent.type(screen.getByLabelText(/Note for us/), "By Friday");
    await userEvent.click(screen.getByRole("button", { name: "Ask for a quote" }));
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("/account/quotes/q1"));
    expect(POST).toHaveBeenCalledWith("/v1/store/quotes", { body: expect.objectContaining({ idempotencyKey: "key-1", note: "By Friday", shipping: expect.objectContaining({ phone: "+919800000001" }) }) });
  });
});
