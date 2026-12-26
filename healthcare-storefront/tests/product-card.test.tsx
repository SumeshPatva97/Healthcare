import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Price } from "@/components/catalogue/price";
import { QuantityPrices } from "@/components/catalogue/quantity-prices";
import { ProductCard, ProductTiles } from "@/components/product-card";
import type { ProductCardData, StorePrice } from "@/lib/catalogue";
import { formatPaise, savedPercent } from "@/lib/money";

vi.mock("server-only", () => ({}));

const retail: StorePrice = { mrpPaise: 249900, pricePaise: 219900, beforeDiscountPaise: 219900, taxIncluded: true, taxRateBasisPoints: 1800, minQuantity: 1, multiple: 1, breaks: [] };
const business: StorePrice = { ...retail, pricePaise: 150000, beforeDiscountPaise: 150000, taxIncluded: false };
const product: ProductCardData = { id: "1", name: "Sample", slug: "sample", brand: "Brand", herbal: false, summary: null, image: null, netQuantity: "1 kg", variantCount: 1, variantId: "v1", from: retail, availability: "IN_STOCK", rating: null };

describe("money", () => {
  it("uses Indian grouping and shows paise only when needed", () => {
    expect(formatPaise(12345600)).toBe("₹1,23,456");
    expect(formatPaise(34950)).toBe("₹349.50");
  });

  it("rejects fractions of a paisa", () => {
    expect(() => formatPaise(10.5)).toThrow(RangeError);
  });

  it("never overstates a saving", () => {
    expect([savedPercent(100_00, 85_01), savedPercent(100_00, 100_00), savedPercent(90_00, 100_00)]).toEqual([14, 0, 0]);
  });
});

describe("Price", () => {
  it("shows the MRP and saving of a retail price only when it is lower", () => {
    const { container, rerender } = render(<Price price={retail} />);
    expect(container).toHaveTextContent("₹2,199MRP ₹2,49912% offIncludes GST");
    rerender(<Price price={{ ...retail, mrpPaise: 219900 }} />);
    expect(container).toHaveTextContent(/^₹2,199Includes GST$/);
  });

  it("shows a business price without GST and does not call the tax a saving", () => {
    const { container, rerender } = render(<Price price={business} large />);
    expect(container).toHaveTextContent("+ 18% GST");
    expect(container).not.toHaveTextContent(/save|off|Includes GST/);
    rerender(<Price price={{ ...business, taxRateBasisPoints: null, beforeDiscountPaise: 160000 }} />);
    expect(container).toHaveTextContent("₹1,500Usually ₹1,600+ GST");
  });
});

describe("QuantityPrices", () => {
  it("starts at the smallest order and leaves out prices nobody can use", () => {
    const breaks = [[1, 100_00], [10, 90_00], [50, 80_00]].map(([minQuantity, pricePaise]) => ({ minQuantity: minQuantity!, pricePaise: pricePaise! }));
    render(<QuantityPrices price={{ ...business, breaks, minQuantity: 12, multiple: 6 }} />);
    expect(screen.getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual(["12 or more₹90", "50 or more₹80"]);
    expect(screen.getByText(/Smallest order: 12 units/)).toHaveTextContent("Sold in multiples of 6.");
  });
});

describe("ProductCard", () => {
  it("states in words when a product is out of stock or herbal", () => {
    render(<ProductCard product={{ ...product, availability: "OUT_OF_STOCK", herbal: true }} />);
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    expect(screen.getByText("Ayurvedic")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sample" })).toHaveAttribute("href", "/products/sample");
  });

  it("says that the price is the lowest of several options", () => {
    const { container } = render(<ProductCard product={{ ...product, variantCount: 3 }} />);
    expect(container).toHaveTextContent("3 options");
    expect(container).toHaveTextContent("From ₹2,199");
  });

  it("offers the cart only when there is one option and it can be bought", () => {
    const { rerender } = render(<ProductCard product={product} />);
    expect(screen.getByRole("button", { name: "Add to cart: Sample" })).toBeInTheDocument();
    rerender(<ProductCard product={{ ...product, availability: "OUT_OF_STOCK" }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "View: Sample" })).toHaveAttribute("href", "/products/sample");
    rerender(<ProductCard product={{ ...product, variantCount: 3, variantId: null }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Options: Sample" })).toHaveAttribute("href", "/products/sample");
  });

  it("shows the saving on the picture, but never for a business price", () => {
    const { container, rerender } = render(<ProductCard product={{ ...product, summary: "About it" }} />);
    expect(container).toHaveTextContent(/^Save 12%SampleBrand, 1 kgAbout it₹2,199MRP ₹2,499Includes GST/);
    rerender(<ProductCard product={{ ...product, from: business }} />);
    expect(container).not.toHaveTextContent("Save");
  });

  it("has a small form that still says when a price has no GST in it", () => {
    render(<ProductTiles products={[product, { ...product, id: "2", from: business, variantCount: 2 }]} />);
    expect(screen.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Sample₹2,199", "SampleFrom ₹1,500 + GST"]);
  });
});
