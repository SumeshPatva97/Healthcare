import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setSaved } from "@/app/account/wishlist/actions";
import { COME_BACK } from "@/app/account/wishlist/come-back";
import { pageAfterLogin } from "@/proxy";
import { GET as comeBack } from "@/app/account/wishlist/continue/route";
import WishlistPage from "@/app/account/wishlist/page";
import { WishlistForm } from "@/app/account/wishlist/wishlist-form";
import type { FormAction } from "@/lib/api/form";

const { GET, PUT, DELETE, jar, redirect } = vi.hoisted(() => ({
  GET: vi.fn(), PUT: vi.fn(), DELETE: vi.fn(),
  jar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  redirect: vi.fn((path: string) => { throw new Error(`redirect ${path}`); }),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/api/server", () => ({ api: { GET, PUT, DELETE }, load: async (request: Promise<{ data: unknown }>) => (await request).data }));
// Has its own request, which a page cannot wait for in this kind of test.
vi.mock("@/components/product/wishlist-button", () => ({ WishlistButton: () => null }));

const answer = (status: number, data?: unknown) => ({ data, response: new Response(null, { status }) });
beforeEach(() => vi.clearAllMocks());

describe("wishlist button", () => {
  it("says what it will do for which product, and shows why it failed", async () => {
    const action: FormAction = async () => ({ message: "Your wishlist can hold up to 100 products." });
    const { rerender } = render(<WishlistForm saved={false} productName="Whey" action={action} />);
    await userEvent.click(screen.getByRole("button", { name: "Save to wishlist: Whey" }));
    expect(await screen.findByText(/up to 100/)).not.toHaveClass("sr-only");
    rerender(<WishlistForm saved productName="Whey" action={action} />);
    expect(screen.getByRole("button", { name: "Remove from wishlist: Whey" })).toBeEnabled();
  });

  it("sends a visitor to log in and remembers only the product", async () => {
    PUT.mockResolvedValue(answer(401));
    await expect(setSaved("p1", true, {}, new FormData())).rejects.toThrow("redirect /login");
    expect(jar.set).toHaveBeenCalledWith(COME_BACK, "p1", expect.objectContaining({ httpOnly: true, sameSite: "lax" }));
  });

  it("does not break when the server cannot be reached", async () => {
    PUT.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await setSaved("p1", true, {}, new FormData())).toMatchObject({ message: "The server could not be reached. Please try again." });
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("returning after login", () => {
  it("goes to the product once, and never to an address from the cookie", async () => {
    jar.get.mockReturnValue({ value: "p1" });
    GET.mockResolvedValueOnce(answer(200, { data: [{ slug: "whey" }] }));
    await expect(comeBack()).rejects.toThrow(/^redirect \/products\/whey$/);
    expect(jar.delete).toHaveBeenCalledWith(COME_BACK);

    jar.get.mockReturnValue({ value: "//evil.example" });
    GET.mockResolvedValueOnce(answer(400));
    await expect(comeBack()).rejects.toThrow(/^redirect \/account$/);
    GET.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    await expect(comeBack()).rejects.toThrow(/^redirect \/account$/);
  });
});

describe("the page to open after login", () => {
  const page = (address: string, ...names: string[]) => pageAfterLogin(new URL(address, "https://shop.example"), names);
  const order = "/account/orders/0b9b8f1e-6c0e-4f8e-9a51-0d6f8f3f8a11";

  it("remembers checkout and an account page opened from an email", async () => {
    expect(page("/login?next=/checkout")).toBe("/checkout");
    expect(page(order)).toBe(order);
    expect(page(order, "healtheasy_cart")).toBe(order);
    jar.get.mockReturnValue({ value: order });
    await expect(comeBack()).rejects.toThrow(`redirect ${order}`);
  });

  it("ignores other pages, other websites and people who are logged in", () => {
    for (const address of ["/login", "/login?next=//evil.example", "/login?next=https://evil.example", "/login?next=/account/orders/..%2f..", "/account/security", "/products"]) expect(page(address)).toBeNull();
    expect(page(order, "healtheasy_customer")).toBeNull();
    expect(page(order, "__Host-healtheasy_customer")).toBeNull();
  });
});

describe("wishlist page", () => {
  const product = (id: string) => ({
    id, slug: id, name: `Product ${id}`, brand: "Brand", herbal: false, summary: null, image: null, netQuantity: "1 kg", variantCount: 1, rating: null, availability: "IN_STOCK",
    from: { mrpPaise: 10000, pricePaise: 9000, beforeDiscountPaise: 9000, taxIncluded: true, taxRateBasisPoints: 1800, minQuantity: 1, multiple: 1, breaks: [] },
  });

  it("shows every saved product in order, asking for at most 24 at a time", async () => {
    const ids = Array.from({ length: 50 }, (_, index) => `p${index}`);
    GET.mockImplementation(async (path: string, options?: { params: { query: { ids: string; pageSize: number } } }) => {
      if (path === "/v1/store/wishlist") return answer(200, { data: ids });
      const wanted = options!.params.query.ids.split(",");
      expect(wanted.length).toBeLessThanOrEqual(24);
      return answer(200, { data: wanted.slice(0, options!.params.query.pageSize).map(product) });
    });
    render(await WishlistPage());
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(ids.map((id) => `Product ${id}`));
  });

  it("leads to the products when it is empty", async () => {
    GET.mockResolvedValue(answer(200, { data: [] }));
    render(await WishlistPage());
    expect(screen.getByRole("link", { name: "See all products" })).toHaveAttribute("href", "/products");
    expect(GET).toHaveBeenCalledTimes(1);
  });
});
