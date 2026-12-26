import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, patch, session } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  session: { id: "me", role: "manager", permissions: [] as string[] },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api: { GET: get, POST: post, PATCH: patch }, load: async (request: Promise<{ data: unknown }>) => (await request).data }));

import OrderPage from "@/app/(app)/orders/[id]/page";
import SettingsPage from "@/app/(app)/settings/page";
import { RefundCard } from "@/components/refund-card";
import { TaxDocument } from "@/components/tax-document";
import { waitingFor } from "@/lib/waiting";

const at = "2026-12-26T06:00:00.000Z";
const address = { name: "Asha", phone: "+919800000000", line1: "1 Road", line2: null, city: "Pune", stateCode: "27", pincode: "411001" };
const NOTHING = { cancel: false, reallocate: false, dispatch: false, deliver: false, undelivered: false, addTransfer: false, refund: false };
const order = {
  id: "o1", number: "HE-1", status: "CONFIRMED", createdAt: at, paymentMethod: "ONLINE", paid: true, refundedPaise: 0, email: "a@example.com", phone: "+919800000000", gstin: null, businessName: null,
  taxIncluded: true, subtotalPaise: 100000, couponCode: null, couponPaise: 0, shippingPaise: 6000, taxPaise: 5000, totalPaise: 106000, buyerNote: null, cancelReason: null, reservedUntil: null,
  items: [{ id: "i1", product: { name: "Whey", slug: "whey" }, name: "1 kg", sku: "W1", hsnCode: "2106", quantity: 2, unitPricePaise: 50000, couponPaise: 0, taxRate: 500, taxablePaise: 95000, taxPaise: 5000, totalPaise: 100000, refundableQuantity: 2, refundablePaise: 100000 }],
  shipping: address, billing: address, shipments: [], invoice: null, creditNotes: [], organisationId: null, assignee: null, attention: null, history: [], notes: [], refunds: [], transfers: [],
  picking: [{ itemId: "i1", batchNumber: "B7", expiresOn: "2027-06-30", quantity: 2, problem: null as string | null }],
  refundablePaise: 106000,
  shippingRefundablePaise: 6000,
  can: NOTHING,
};
const ok = { data: {}, response: new Response(null, { status: 200 }) };
const show = async (change: object) => {
  get.mockResolvedValue({ data: { ...order, ...change } });
  render(await OrderPage({ params: Promise.resolve({ id: "o1" }), searchParams: Promise.resolve({}) }));
};

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue(ok);
  patch.mockResolvedValue(ok);
  Object.assign(session, { id: "me", role: "manager", permissions: ["orders:read", "orders:update", "refunds:create", "refunds:approve"] });
});

describe("order actions", () => {
  const all = { ...NOTHING, cancel: true, reallocate: true, dispatch: true, refund: true };
  const names = ["Cancel order", "Choose other batches", "Dispatch order", "Start refund"];
  const shown = () => names.filter((name) => screen.queryAllByRole("button", { name, hidden: true }).length > 0);

  it("follow the state of the order", async () => {
    await show({ can: all });
    expect(shown()).toEqual(names);
  });
  it("are hidden when the order does not allow them", async () => {
    await show({});
    expect(shown()).toEqual([]);
  });
  it("are hidden from people without the permission", async () => {
    session.permissions = ["orders:read"];
    await show({ can: all });
    expect(shown()).toEqual([]);
  });
});

describe("picking list", () => {
  it("points out a batch that cannot be sent", async () => {
    await show({ picking: [{ ...order.picking[0], problem: "Recalled" }] });
    expect(screen.getByText(/One batch on this list cannot be sent/)).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Picking list" })).getByText("Recalled")).toBeInTheDocument();
  });
  it("shows no warning when every batch is fine", async () => {
    await show({});
    expect(screen.queryByText(/cannot be sent/)).not.toBeInTheDocument();
  });
});

describe("starting a refund", () => {
  const can = { ...NOTHING, refund: true };
  const open = async (title: string) => {
    await show({ can });
    await userEvent.click(screen.getByText(title));
    return within(screen.getByText(title).closest("details")!);
  };

  it("sends an amount typed in rupees as paise", async () => {
    const form = await open("Refund an amount");
    await userEvent.type(form.getByLabelText("Amount in rupees"), "1,049.5");
    await userEvent.type(form.getByLabelText("Reason"), "Late");
    await userEvent.click(form.getByRole("button", { name: "Start refund" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0]?.[1].body).toEqual({ reason: "Late", amountPaise: 104950 });
  });

  it("sends chosen units and delivery, and puts an API error beside the item", async () => {
    post.mockResolvedValue({ response: new Response(null, { status: 400 }), error: { error: { code: "VALIDATION_FAILED", message: "Check this.", fields: [{ path: "items.0.quantity", message: "Too many." }] } } });
    const form = await open("Refund items");
    const units = form.getByLabelText("Whey, 1 kg");
    await userEvent.clear(units);
    await userEvent.type(units, "1");
    await userEvent.selectOptions(form.getByLabelText(/Delivery charge/), "yes");
    await userEvent.type(form.getByLabelText("Reason"), "Damaged");
    await userEvent.click(form.getByRole("button", { name: "Start refund" }));
    expect(await form.findByText("Too many.")).toBeInTheDocument();
    expect(post.mock.calls[0]?.[1].body).toEqual({ reason: "Damaged", items: [{ itemId: "i1", quantity: 1 }], shipping: true });
    expect(form.getByLabelText(/Delivery charge/)).toHaveValue("yes");
  });

  it("refuses an empty choice without asking the API", async () => {
    const form = await open("Refund items");
    await userEvent.type(form.getByLabelText("Reason"), "Nothing");
    await userEvent.click(form.getByRole("button", { name: "Start refund" }));
    expect(await form.findByText(/Choose at least one item/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});

describe("deciding a refund", () => {
  type Props = Parameters<typeof RefundCard>[0];
  const refund = { id: "r1", order: { id: "o1", number: "HE-1" }, amountPaise: 600000, status: "REQUESTED", method: "ORIGINAL", reason: "Damaged", requestedBy: { id: "me", name: "Me" }, decidedBy: null, decisionNote: null, reference: null, lastError: null, stuck: false, hasDestination: false, completedAt: null, createdAt: at };
  const card = (change: object = {}) => render(<RefundCard refund={{ ...refund, ...change } as unknown as Props["refund"]} session={session as unknown as Props["session"]} />);
  const approve = () => screen.queryByRole("button", { name: /^Approve/, hidden: true });

  it("cannot be done by the person who asked", () => {
    card();
    expect(approve()).not.toBeInTheDocument();
    expect(screen.getByText(/somebody else must approve/)).toBeInTheDocument();
  });
  it("needs a written reason from a Superadmin who asked", () => {
    session.role = "superadmin";
    card();
    expect(approve()).toBeInTheDocument();
    expect(screen.getByLabelText(/approving your own request/)).toBeRequired();
  });
  it("can be done by somebody else with the permission only", () => {
    const { unmount } = card({ requestedBy: { id: "other", name: "Other" } });
    expect(approve()).toBeInTheDocument();
    unmount();
    session.permissions = ["refunds:read"];
    card({ requestedBy: { id: "other", name: "Other" } });
    expect(approve()).not.toBeInTheDocument();
  });
  it("shows bank details only after asking for them", async () => {
    get.mockResolvedValue({ ...ok, data: { kind: "UPI", upiId: "asha@upi" } });
    card({ status: "APPROVED", method: "MANUAL", hasDestination: true });
    expect(get).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Show payment details" }));
    expect(await screen.findByText("UPI ID: asha@upi")).toBeInTheDocument();
  });
});

describe("settings", () => {
  const settings = {
    stock: { minShelfPercent: 30, minShelfDays: 60, nearExpiryDays: 90, reservationMinutes: 15 },
    business: { dispatchState: null, legalName: "", gstin: "", address: "", email: "", phone: "", fssaiLicence: "", bankAccountName: "", bankAccountNumber: "", bankIfsc: "", bankName: "", grievanceOfficer: "" },
    checkout: { retailShippingPaise: 6000, freeShippingFromPaise: 99900, businessShippingBasePaise: 10050, businessShippingPerKgPaise: 2000, codEnabled: true, codLimitPaise: 200000, quoteAbovePaise: 5000000, bankTransferDays: 3, returnDays: 7, refundApprovalPaise: 200000 },
    leads: { fromNewsletter: false },
  };

  it("shows rupees, saves paise and keeps every other rule as it was", async () => {
    session.permissions = ["settings:read", "settings:update"];
    get.mockResolvedValue({ data: settings });
    render(await SettingsPage());
    const charge = screen.getByLabelText("Delivery charge, in rupees");
    expect(charge).toHaveValue("60");
    expect(screen.getByLabelText("First kilogram, in rupees")).toHaveValue("100.50");
    await userEvent.clear(charge);
    await userEvent.type(charge, "49.5");
    await userEvent.click(screen.getByLabelText(/Offer cash on delivery/));
    await userEvent.click(screen.getByRole("button", { name: "Save checkout rules" }));
    await vi.waitFor(() => expect(patch).toHaveBeenCalled());
    expect(patch.mock.calls[0]?.[1].body).toEqual({ checkout: { ...settings.checkout, retailShippingPaise: 4950, codEnabled: false } });
  });

  it("says which company details an invoice still needs", async () => {
    get.mockResolvedValue({ data: { ...settings, business: { ...settings.business, legalName: "Healtheasy", dispatchState: "27" } } });
    render(await SettingsPage());
    expect(screen.getByRole("note")).toHaveTextContent("still missing: GSTIN, address.");
  });
});

describe("tax documents", () => {
  const amounts = { taxablePaise: 100000, cgstPaise: 2500, sgstPaise: 2500, igstPaise: 0, totalPaise: 105000 };
  const document = {
    id: "d1", kind: "INVOICE" as const, number: "HE/26-27/000001", issuedOn: "2026-12-26", orderNumber: "HE-1", against: null,
    seller: { legalName: "Healtheasy", gstin: "27AAAAA0000A1Z5", address: "1 Road", email: "", phone: "", fssaiLicence: "", stateCode: "27" },
    buyer: { name: "Asha", gstin: null, billing: { ...address, stateCode: "27" as const }, shipping: { ...address, stateCode: "27" as const } },
    placeOfSupply: "27", interState: false, lines: [{ description: "Whey", hsnCode: "2106", quantity: 1, taxRate: 500, ...amounts }], ...amounts,
  };
  const headers = () => screen.getAllByRole("columnheader").map((cell) => cell.textContent);

  it("show CGST and SGST inside a state, with both digits of the paise", () => {
    render(<TaxDocument document={document} />);
    expect(headers()).toEqual(expect.arrayContaining(["CGST", "SGST"]));
    expect(headers()).not.toContain("IGST");
    expect(screen.getAllByText("1,050.00")).toHaveLength(2);
  });
  it("show IGST between states, and the invoice a credit note corrects", () => {
    render(<TaxDocument document={{ ...document, kind: "CREDIT_NOTE", interState: true, against: { number: "HE/26-27/000001", issuedOn: "2026-12-20", reason: "Damaged" } }} />);
    expect(headers()).toContain("IGST");
    expect(headers()).not.toContain("CGST");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Credit note");
    expect(screen.getByText(/For invoice HE\/26-27\/000001/)).toBeInTheDocument();
  });
});

describe("overview numbers", () => {
  it("ask only for lists the person may read, and leave out one that fails", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/refunds") ? Promise.reject(new Error("offline")) : { data: { meta: { total: 4 } } }));
    const rows = await waitingFor({ ...session, permissions: ["orders:read", "refunds:read"] } as unknown as Parameters<typeof waitingFor>[0]);
    expect(rows.map(({ label, total }) => [label, total])).toEqual([["Orders to dispatch", 4], ["Orders needing attention", 4]]);
    expect(get.mock.calls.every(([path]) => /\/(orders|refunds)$/.test(path as string))).toBe(true);
  });
});
