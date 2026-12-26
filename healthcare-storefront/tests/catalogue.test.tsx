import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Filters } from "@/components/catalogue/filters";
import { Gallery } from "@/components/catalogue/gallery";
import { categoryTabs, categoryTrail, chooseVariant, countryName, listingHref, pageNumbers, readListing, type Category, type Product, type Variant } from "@/lib/catalogue";
import { shared } from "@/lib/catalogue-public";
import { listingMetadata, productData, shorten } from "@/lib/catalogue-seo";

vi.mock("server-only", () => ({}));

describe("the web address of a listing", () => {
  it("survives a round trip", () => {
    const listing = readListing({ q: " whey & oats ", brand: "good-brand", country: "IN", inStock: "true", sort: "-price", page: "3" });
    const href = listingHref("/products", listing);
    expect(href).toBe("/products?q=whey+%26+oats&brand=good-brand&country=IN&inStock=true&sort=-price&page=3");
    expect(readListing(Object.fromEntries(new URL(href, "http://x").searchParams))).toEqual(listing);
  });

  it("ignores anything that cannot be right", () => {
    const plain = { sort: "newest", page: 1 };
    const odd = [
      {}, { q: "", brand: "", sort: "", page: "" }, { brand: "A B" }, { brand: "../x" }, { country: "india" }, { classification: "<b>" }, { inStock: "maybe" },
      { sort: "cheapest" }, { sort: "constructor" }, { sort: "relevance" }, { page: "-1" }, { page: "1.5" }, { page: "x" }, { brand: ["%00", "good"] },
    ];
    for (const params of odd) expect(listingHref("/products", readListing(params))).toBe("/products");
    expect(readListing({})).toMatchObject(plain);
    expect(readListing({ page: "999999" }).page).toBeLessThanOrEqual(10_000);
    expect(readListing({ q: "x".repeat(500) }).q).toHaveLength(100);
  });

  it("keeps searches out of search engines and points filtered lists to the plain one", () => {
    const about = (params: Record<string, string>) => listingMetadata("/products", readListing(params), "All", "Text");
    expect(about({ q: "whey" }).robots).toEqual({ index: false });
    expect(about({ brand: "x", page: "2" }).alternates?.canonical).toBe("http://localhost:3000/products");
    expect(about({ page: "2" }).alternates?.canonical).toBe("http://localhost:3000/products?page=2");
  });

  it("shows the first, last and nearby pages", () => {
    expect(pageNumbers(1, 2)).toEqual([1, 2]);
    expect(pageNumbers(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
  });
});

describe("Filters", () => {
  it("is a plain form that keeps the search and a choice without products", () => {
    const choices = { brands: [{ value: "a", name: "Brand A", count: 2 }], classifications: [], countries: [{ value: "IN", name: "IN", count: 2 }], categories: [], inStock: 1 };
    const { container } = render(<Filters path="/products" listing={readListing({ q: "whey", brand: "gone", country: "IN" })} choices={choices} />);
    const form = container.querySelector("form")!;
    expect(form).toHaveAttribute("action", "/products");
    expect(Object.fromEntries(new FormData(form))).toEqual({ q: "whey", sort: "relevance", brand: "gone", classification: "", country: "IN" });
    // An empty choice such as "All types" must not stop the browser from sending the form.
    expect(form.checkValidity()).toBe(true);
    expect(screen.getAllByRole("option", { name: "India (2)" }).length).toBeGreaterThan(0);
  });
});

describe("products", () => {
  const price = { mrpPaise: 100_00, pricePaise: 90_50, beforeDiscountPaise: 90_50, taxIncluded: true, taxRateBasisPoints: 1800, minQuantity: 1, multiple: 1, breaks: [] };
  const variant = (sku: string, extra: Partial<Variant> = {}): Variant => ({ id: `id-${sku}`, sku, name: sku, netQuantity: "1", price, availability: "IN_STOCK", attributes: [], ...extra });
  const product = { name: "Whey", slug: "whey", summary: null, description: "</script><b>", images: [], brand: { name: "B", slug: "b" }, rating: null, variants: [variant("A"), variant("B")] } as unknown as Product;

  it("opens on the variant in the address, or else on one that can be bought", () => {
    const variants = [variant("A", { availability: "OUT_OF_STOCK" }), variant("B"), variant("C")];
    expect([chooseVariant(variants, "C"), chooseVariant(variants, "id-A"), chooseVariant(variants, "nothing"), chooseVariant(variants, ["A"])].map((row) => row?.sku)).toEqual(["C", "A", "B", "B"]);
    expect(chooseVariant([variants[0]!], undefined)?.sku).toBe("A");
  });

  it("tells search engines retail prices and real reviews only", () => {
    expect(productData(product)).toMatchObject({ offers: [{ price: "90.50", priceCurrency: "INR" }, { sku: "B" }] });
    expect(productData(product)).not.toHaveProperty("aggregateRating");
    const forBusiness = productData({ ...product, variants: [variant("A", { price: { ...price, pricePaise: 41_23, taxIncluded: false } })] });
    expect(forBusiness).not.toHaveProperty("offers");
    expect(JSON.stringify(forBusiness)).not.toContain("41.23");
  });

  it("finds the way up from a category, and names countries", () => {
    const row = (id: string, parentId: string | null): Category => ({ id, slug: id, name: id, description: null, parentId });
    expect(categoryTrail([row("a", null), row("b", "a"), row("c", "b")], "c").map(({ slug }) => slug)).toEqual(["a", "b", "c"]);
    expect(categoryTrail([row("a", "b"), row("b", "a")], "a")).toHaveLength(2);
    expect(categoryTrail([], "x")).toEqual([]);
    expect([countryName("DE"), countryName("?")]).toEqual(["Germany", "?"]);
  });

  it("offers the categories below this one as tabs, or else those beside it", () => {
    const row = (id: string, parentId: string | null): Category => ({ id, slug: id, name: id, description: null, parentId });
    const all = [row("a", null), row("b", null), row("a1", "a"), row("a2", "a")];
    const tabs = (id?: string) => {
      const { all: first, items } = categoryTabs(all, all.find((item) => item.id === id));
      return [first, ...items.map(({ slug }) => slug)];
    };
    expect(tabs()).toEqual(["/products", "a", "b"]);
    expect(tabs("a")).toEqual(["/categories/a", "a1", "a2"]);
    expect(tabs("a2")).toEqual(["/categories/a", "a1", "a2"]);
    expect(tabs("b")).toEqual(["/products", "a", "b"]);
  });

  it("makes one short line of a text for search engines", () => {
    expect([shorten(" One\n\n two "), shorten(""), shorten(null), shorten("x".repeat(300))?.length]).toEqual(["One two", undefined, undefined, 160]);
  });

  it("goes round the pictures with the arrows", async () => {
    const image = (id: string) => ({ id, url: `https://media.test/${id}`, alt: `Picture ${id}`, width: 10, height: 10 });
    const { rerender } = render(<Gallery name="Sample" images={[image("a"), image("b"), image("c")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Previous picture" }));
    expect(screen.getByRole("img", { name: "Picture c" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next picture" }));
    expect(screen.getByRole("img", { name: "Picture a" })).toBeInTheDocument();
    rerender(<Gallery name="Sample" images={[image("a")]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("changes the picture with the keyboard", async () => {
    const image = (id: string) => ({ id, url: `https://media.test/${id}`, alt: `Picture ${id}`, width: 10, height: 10 });
    render(<Gallery name="Sample" images={[image("a"), image("b")]} />);
    expect(screen.getByRole("img", { name: "Picture a" })).toHaveAttribute("fetchpriority", "high");
    for (let times = 0; times < 4; times++) await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("img", { name: "Picture b" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show picture 2 of 2" })).toHaveAttribute("aria-current", "true");
  });
});

describe("answers shared by all visitors", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("are asked for again after 30 seconds, and failures are not kept", async () => {
    const ask = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const load = shared(ask);
    await expect(load()).rejects.toThrow("down");
    expect([await load(), await load()]).toEqual([1, 1]);
    vi.advanceTimersByTime(30_001);
    expect(await load()).toBe(2);
    vi.useRealTimers();
  });
});
