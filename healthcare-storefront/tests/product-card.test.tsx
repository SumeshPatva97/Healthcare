import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductCard } from "@/components/product-card";
import { formatPaise } from "@/lib/money";

const product = { href: "/p/x", name: "Sample", brand: "Brand", packSize: "1 kg", pricePaise: 219900, mrpPaise: 249900, inStock: true };

describe("formatPaise", () => {
  it("uses Indian grouping and shows paise only when needed", () => {
    expect(formatPaise(12345600)).toBe("₹1,23,456");
    expect(formatPaise(34950)).toBe("₹349.50");
  });

  it("rejects fractions of a paisa", () => {
    expect(() => formatPaise(10.5)).toThrow(RangeError);
  });
});

describe("ProductCard", () => {
  it("shows the MRP only when the price is lower", () => {
    const { rerender } = render(<ProductCard {...product} />);
    expect(screen.getByText("₹2,499")).toBeInTheDocument();
    rerender(<ProductCard {...product} mrpPaise={219900} />);
    expect(screen.queryByText(/MRP/)).not.toBeInTheDocument();
  });

  it("states in words when a product is out of stock", () => {
    render(<ProductCard {...product} inStock={false} />);
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });
});
