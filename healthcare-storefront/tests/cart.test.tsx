import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CartPage from "@/app/cart/page";
import { AddToCart } from "@/components/cart/add-to-cart";
import { Totals } from "@/components/orders/totals";
import { missingForFreeDelivery, quantityRules, type Cart, type CartLine } from "@/lib/cart";
import { countUnits } from "@/lib/cart-data";

const { GET, POST, refresh, jar } = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), refresh: vi.fn(), jar: { getAll: vi.fn() } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/api/server", () => ({ api: { GET, POST }, OWN_COOKIE: /^healtheasy_/ }));

const answer = (data?: unknown, status = 200) => ({ data, response: new Response(null, { status }) });
const line: CartLine = {
  variantId: "v1", product: { name: "Whey", slug: "whey" }, name: "1 kg", sku: "W1", image: null, quantity: 2, minQuantity: 1, multiple: 1,
  unitPricePaise: 300_00, beforeDiscountPaise: 300_00, mrpPaise: 400_00, linePaise: 600_00, problem: null,
};
const retail = { taxIncluded: true, subtotalPaise: 600_00, couponPaise: 0, shippingPaise: 60_00, taxPaise: 100_00, totalPaise: 660_00 };
const cart: Cart = { lines: [line], count: 2, coupon: null, totals: retail, freeShippingFromPaise: 999_00, needsQuote: false, ready: true };

beforeEach(() => vi.clearAllMocks());

describe("quantity rules", () => {
  it.each([[1, 1, 1], [12, 6, 12], [10, 6, 12], [1, 5, 5]])("a minimum of %i in multiples of %i starts at %i", (minQuantity, multiple, min) => {
    expect(quantityRules({ minQuantity, multiple })).toEqual({ min, step: multiple });
  });
});

describe("AddToCart", () => {
  it("starts at the smallest order, sends the chosen variant and leads to the cart", async () => {
    POST.mockResolvedValue(answer(cart));
    render(<AddToCart variantId="v1" price={{ minQuantity: 10, multiple: 6 }} />);
    const box = screen.getByLabelText("Quantity");
    expect(box).toHaveValue(12);
    await userEvent.clear(box);
    await userEvent.type(box, "18");
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(await screen.findByRole("link", { name: "See your cart" })).toHaveAttribute("href", "/cart");
    expect(POST).toHaveBeenCalledWith("/v1/store/cart/items", { body: { variantId: "v1", quantity: 18 } });
    expect(refresh).toHaveBeenCalled();
  });

  it("names the product on a card and shows why it failed", async () => {
    POST.mockResolvedValue({ error: { error: { code: "CONFLICT", message: "A cart holds up to 50 products. Remove one first." } }, response: new Response(null, { status: 409 }) });
    render(<AddToCart variantId="v1" price={{ minQuantity: 1, multiple: 1 }} cardOf="Whey" />);
    await userEvent.click(screen.getByRole("button", { name: "Add to cart: Whey" }));
    expect(await screen.findByText(/up to 50 products/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("Totals", () => {
  it("says that GST is included for retail", () => {
    const { container } = render(<Totals totals={retail} />);
    expect(container).toHaveTextContent("Products₹600Delivery₹60Total₹660Includes ₹100 GST.");
  });

  it("adds GST for a business, and shows the coupon and free delivery", () => {
    const { container } = render(<Totals totals={{ taxIncluded: false, subtotalPaise: 600_00, couponPaise: 100_00, shippingPaise: 0, taxPaise: 90_00, totalPaise: 590_00 }} couponCode="SAVE" />);
    expect(container).toHaveTextContent("Products (without GST)₹600Coupon SAVE-₹100DeliveryFreeGST₹90Total₹590");
    expect(container).not.toHaveTextContent("Includes");
  });
});

describe("free delivery", () => {
  it("counts what is missing after the coupon, and nothing once it is free or for a business", () => {
    expect(missingForFreeDelivery({ ...cart, totals: { ...retail, couponPaise: 100_00 } })).toBe(499_00);
    expect(missingForFreeDelivery({ ...cart, totals: { ...retail, shippingPaise: 0 } })).toBe(0);
    expect(missingForFreeDelivery({ ...cart, freeShippingFromPaise: null })).toBe(0);
  });
});

describe("cart page", () => {
  const show = async (data: Cart) => {
    GET.mockResolvedValue(answer(data));
    return render(await CartPage());
  };

  it("leads to checkout, or to a quote for a large business order", async () => {
    const { unmount } = await show(cart);
    expect(screen.getByRole("link", { name: "Checkout" })).toHaveAttribute("href", "/checkout");
    expect(screen.getByText("Add ₹399 more for free delivery.")).toBeInTheDocument();
    unmount();
    await show({ ...cart, needsQuote: true, freeShippingFromPaise: null, totals: { ...retail, taxIncluded: false } });
    expect(screen.getByRole("link", { name: "Ask for a quote" })).toBeInTheDocument();
    expect(screen.getByText("Prices without GST")).toBeInTheDocument();
  });

  it("explains a problem and does not offer checkout", async () => {
    await show({ ...cart, ready: false, lines: [{ ...line, problem: "Only 1 unit is left. Lower the quantity." }] });
    expect(screen.getByText(/Only 1 unit is left/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Checkout" })).toBeNull();
  });
});

describe("number of units in the header", () => {
  it("is left out when the cart cannot be loaded, is slow, or cannot exist", async () => {
    jar.getAll.mockReturnValue([]);
    expect(await countUnits()).toBeNull();
    expect(GET).not.toHaveBeenCalled();

    jar.getAll.mockReturnValue([{ name: "healtheasy_cart" }]);
    GET.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect(await countUnits()).toBeNull();
    GET.mockResolvedValueOnce(answer(cart));
    expect(await countUnits()).toBe(2);

    vi.useFakeTimers();
    GET.mockReturnValueOnce(new Promise(() => {}));
    const slow = countUnits();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await slow).toBeNull();
    vi.useRealTimers();
  });
});
