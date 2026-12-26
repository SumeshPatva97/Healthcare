import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetails } from "@/components/orders/order-details";
import { PaymentWindow } from "@/components/orders/payment-window";
import { TaxDocument } from "@/components/orders/tax-document";
import { orderState, orderSteps, timeLeft, type StoreOrder } from "@/lib/orders";

const { POST, redirect } = vi.hoisted(() => ({ POST: vi.fn(), redirect: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/api/server", () => ({ api: { POST } }));

const address = { name: "Asha", phone: "+919800000001", line1: "1 Hill Road", line2: null, city: "Pune", stateCode: "27" as const, pincode: "411001" };
const cannot = { pay: false, confirmCode: false, cancel: false, return: false, sendTransfer: false, addRefundDetails: false };
const order: StoreOrder = {
  id: "o1", number: "HE-7K3M-9QXD", status: "PENDING", createdAt: "2026-12-26T06:00:00.000Z", paymentMethod: "ONLINE", paid: false, refundedPaise: 0, email: "a@b.in", phone: "+919800000001",
  gstin: null, businessName: null, taxIncluded: true, subtotalPaise: 500_00, couponCode: null, couponPaise: 0, shippingPaise: 0, taxPaise: 0, totalPaise: 500_00, buyerNote: null, cancelReason: null,
  reservedUntil: null, confirmedAt: null, dispatchedAt: null, deliveredAt: null,
  items: [{ id: "i1", product: { name: "Whey", slug: "whey" }, name: "1 kg", sku: "W1", hsnCode: "2106", quantity: 1, unitPricePaise: 500_00, couponPaise: 0, taxRate: 0, taxablePaise: 500_00, taxPaise: 0, totalPaise: 500_00 }],
  shipping: address, billing: address, shipments: [], invoice: null, creditNotes: [], can: cannot, returnUntil: null, bank: null, transfers: [], refunds: [],
};
const show = (changes: Partial<StoreOrder>, accessKey?: string) => render(<OrderDetails order={{ ...order, ...changes }} returns={[]} accessKey={accessKey} />);
const done = (data?: unknown) => ({ data, response: new Response(null, { status: data ? 200 : 204 }) });

beforeEach(() => vi.resetAllMocks());

describe("order status in words", () => {
  it.each([
    ["PENDING", "ONLINE", "Waiting for payment"], ["PENDING", "COD", "Waiting for your code"], ["PENDING", "BANK_TRANSFER", "Waiting for your transfer"],
    ["CONFIRMED", "COD", "Confirmed"], ["DISPATCHED", "ONLINE", "On its way"], ["DELIVERED", "ONLINE", "Delivered"],
    ["UNDELIVERED", "COD", "Not delivered"], ["CANCELLED", "ONLINE", "Cancelled"], ["EXPIRED", "ONLINE", "Closed"],
  ] as const)("%s with %s is “%s”", (status, paymentMethod, label) => {
    const state = orderState({ status, paymentMethod });
    expect(state.label).toBe(label);
    expect(state.meaning).toMatch(/\.$/);
  });

  it("says when a transfer is being checked, and asks again after it was refused", () => {
    const transfer = { reference: "UTR1", note: null, createdAt: order.createdAt };
    const waiting = { status: "PENDING", paymentMethod: "BANK_TRANSFER" } as const;
    expect(orderState({ ...waiting, transfers: [{ ...transfer, status: "SUBMITTED" }] }).label).toBe("Checking your transfer");
    expect(orderState({ ...waiting, transfers: [{ ...transfer, status: "REJECTED" }] }).label).toBe("Waiting for your transfer");
  });

  it("promises no further steps once an order has ended", () => {
    const labels = (changes: Partial<StoreOrder>) => orderSteps({ ...order, ...changes }).map(({ label, state }) => `${label} ${state}`);
    expect(labels({ status: "CONFIRMED", confirmedAt: order.createdAt })).toEqual(["Ordered done", "Confirmed done", "Sent next", "Delivered next"]);
    expect(labels({ status: "CANCELLED" })).toEqual(["Ordered done", "Cancelled done"]);
  });

  it("rounds the time left down and ends at zero", () => {
    const at = (minutes: number) => timeLeft(new Date(minutes * 60_000).toISOString(), 0);
    expect([at(0.5), at(1), at(29.9), at(90), at(3 * 1440)]).toEqual([null, "1 minute", "29 minutes", "1 hour", "3 days"]);
  });
});

describe("OrderDetails", () => {
  it("keeps the guest's key in links to our own pages and out of the courier's link", () => {
    const shipment = { courierName: "Courier", trackingNumber: "T1", trackingUrl: "https://courier.example/T1", status: "IN_TRANSIT" as const, events: [] };
    show({ status: "DELIVERED", deliveredAt: order.createdAt, shipments: [shipment], invoice: { id: "n1", number: "HE/26-27/000001" }, can: { ...cannot, return: true } }, "secret");
    expect(screen.getByRole("link", { name: /Invoice/ })).toHaveAttribute("href", "/orders/o1/invoice?key=secret");
    expect(screen.getByRole("link", { name: "Return an item" })).toHaveAttribute("href", "/orders/o1/return?key=secret");
    const outside = screen.getByRole("link", { name: /courier.s website/ });
    expect(outside).toHaveAttribute("href", "https://courier.example/T1");
    expect(outside).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
  });

  it("offers only what can be done now", () => {
    const { unmount } = show({ status: "DISPATCHED" });
    expect(screen.queryByRole("link", { name: /^Pay/ })).toBeNull();
    expect(screen.queryByText("Cancel this order")).toBeNull();
    unmount();
    show({ can: { ...cannot, pay: true, cancel: true } });
    expect(screen.getByRole("link", { name: "Pay ₹500" })).toHaveAttribute("href", "/orders/o1/pay");
    expect(screen.getByText("Cancel this order")).toBeInTheDocument();
  });

  it("confirms a cash order with the code and the guest's key", async () => {
    POST.mockResolvedValue(done(order));
    show({ paymentMethod: "COD", can: { ...cannot, confirmCode: true } }, "secret");
    await userEvent.type(screen.getByLabelText("6-digit code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Confirm order" }));
    expect(await screen.findByText("Your order is confirmed.")).toBeInTheDocument();
    expect(POST).toHaveBeenCalledWith("/v1/store/orders/{id}/confirm-cod", { params: { path: { id: "o1" }, query: { key: "secret" } }, body: { code: "123456" } });
  });

  it("sends a bank account for a refund, and keeps the choice after an error", async () => {
    POST.mockResolvedValue({ error: { error: { code: "VALIDATION_FAILED", message: "Check this.", fields: [{ path: "destination.ifsc", message: "Enter an 11-character IFSC." }] } }, response: new Response(null, { status: 400 }) });
    show({ can: { ...cannot, addRefundDetails: true } });
    const form = within(screen.getByRole("region", { name: "Where should we send your refund?" }));
    await userEvent.click(form.getByLabelText("Bank account"));
    await userEvent.type(form.getByLabelText("Account number"), "12345678");
    await userEvent.click(form.getByRole("button", { name: "Send details" }));
    expect(await form.findByText("Enter an 11-character IFSC.")).toBeInTheDocument();
    expect(form.getByLabelText("Bank account")).toBeChecked();
    expect(POST.mock.calls[0]?.[1].body).toEqual({ destination: { kind: "BANK", name: "", accountNumber: "12345678", ifsc: "" } });
  });
});

describe("payment page", () => {
  it("offers a test payment only for the test provider", async () => {
    POST.mockResolvedValue(done());
    const { rerender } = render(<PaymentWindow order={order} accessKey="secret" window={{ provider: "razorpay", providerOrderId: "p1" }} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Online payment is not available right now");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<PaymentWindow order={order} accessKey="secret" window={null} />);
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<PaymentWindow order={order} accessKey="secret" window={{ provider: "local", providerOrderId: "p1" }} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Test payment");
    expect(screen.getByText("No money is taken.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Do not pay" })).toHaveAttribute("href", "/orders/o1?key=secret");
    await userEvent.click(screen.getByRole("button", { name: "Pay" }));
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("/orders/o1?key=secret"));
    expect(POST).toHaveBeenCalledWith("/v1/store/test-payments/{providerOrderId}", { params: { path: { providerOrderId: "p1" } } });
  });
});

describe("TaxDocument", () => {
  const amounts = { taxablePaise: 100_00, cgstPaise: 9_00, sgstPaise: 9_00, igstPaise: 0, totalPaise: 118_00 };
  const invoice = {
    id: "n1", kind: "INVOICE" as const, number: "HE/26-27/000001", issuedOn: "2026-12-26", orderNumber: order.number, against: null,
    seller: { legalName: "Seller Ltd", gstin: "27AAAAA0000A1Z5", address: "Pune", email: "", phone: "", fssaiLicence: "10012345678901", stateCode: "27" },
    buyer: { name: "Asha", gstin: null, billing: address, shipping: address }, placeOfSupply: "27", interState: false,
    lines: [{ description: "Whey, 1 kg", hsnCode: "2106", quantity: 1, taxRate: 1800, ...amounts }], ...amounts,
  };
  const headings = () => screen.getAllByRole("columnheader").map(({ textContent }) => textContent);

  it("shows CGST with SGST inside the state, and IGST outside it", () => {
    const { container, rerender } = render(<TaxDocument document={invoice} />);
    expect(headings()).toEqual(["Description", "HSN or SAC", "Quantity", "Taxable value", "GST rate", "CGST", "SGST", "Total"]);
    expect(container).toHaveTextContent("₹99%₹99%₹118");
    expect(container).toHaveTextContent("Place of supply:Maharashtra (27)");
    expect(container).toHaveTextContent("FSSAI licence: 10012345678901");
    rerender(<TaxDocument document={{ ...invoice, interState: true, kind: "CREDIT_NOTE", against: { number: "HE/26-27/000001", issuedOn: "2026-12-26", reason: "Damaged" } }} />);
    expect(headings()).toContain("IGST");
    expect(headings()).not.toContain("CGST");
    expect(container).toHaveTextContent(/For invoice:HE\/26-27\/000001 of 26 Dec 2026/);
  });
});
