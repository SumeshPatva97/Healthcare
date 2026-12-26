import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync, statSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { Home } from "@/components/immersive/home";
import { MotionButton } from "@/components/motion/motion-button";
import { QualityChoiceField } from "@/components/motion/quality-choice";
import { QuickView } from "@/components/product/quick-view";
import { artFor, ART_NAMES } from "@/lib/art";
import type { PageContent } from "@/lib/content";
import type { HomeData } from "@/lib/home-data";
import { chooseQuality, getChoice, isMoving, lowest, MOTION_KEY, motionScript, oneLower, QUALITY_KEY, setChoice, setMoving, type DeviceFacts } from "@/lib/quality";

const { peekCart, peekProduct, path } = vi.hoisted(() => ({ peekCart: vi.fn(), peekProduct: vi.fn(), path: { now: "/" } }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), usePathname: () => path.now }));
vi.mock("@/app/cart/actions", () => ({ peekCart, addToCart: vi.fn() }));
vi.mock("@/app/products/actions", () => ({ peekProduct }));

const laptop: DeviceFacts = { webgl2: true, renderer: "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)", maxTexture: 16384, memory: 8, cores: 8, touch: false, reducedMotion: false, saveData: false };

describe("chooseQuality", () => {
  it.each<[string, Partial<DeviceFacts>, string]>([
    ["a usual laptop", {}, "balanced"],
    ["a strong graphics card", { renderer: "NVIDIA GeForce RTX 4070" }, "high"],
    ["few processor cores", { cores: 4 }, "low"],
    ["a good phone", { touch: true }, "balanced"],
    ["a simple phone", { touch: true, memory: 4 }, "low"],
    ["a weak phone", { touch: true, memory: 2 }, "static"],
    ["no WebGL 2", { webgl2: false }, "static"],
    ["drawing without graphics hardware", { renderer: "Google SwiftShader" }, "static"],
    ["reduced motion", { reducedMotion: true }, "static"],
    ["data saving", { saveData: true }, "static"],
  ])("fits %s", (_, facts, quality) => {
    expect(chooseQuality({ ...laptop, ...facts })).toBe(quality);
  });

  it("follows the visitor, but never without WebGL 2", () => {
    expect(chooseQuality({ ...laptop, reducedMotion: true }, "high")).toBe("high");
    expect(chooseQuality(laptop, "static")).toBe("static");
    expect(chooseQuality({ ...laptop, webgl2: false }, "high")).toBe("static");
  });

  it("only ever steps down to still pictures", () => {
    expect([oneLower("high"), oneLower("low"), oneLower("static"), lowest("high", "low")]).toEqual(["balanced", "static", "static", "low"]);
  });
});

describe("choices of the visitor", () => {
  beforeEach(() => {
    localStorage.clear();
    setChoice("auto");
    setMoving(true);
  });

  it("keeps the level of 3D for the next visit", async () => {
    render(<QualityChoiceField />);
    await userEvent.selectOptions(screen.getByLabelText("3D effects"), "Still pictures");
    expect(getChoice()).toBe("static");
    expect(localStorage.getItem(QUALITY_KEY)).toBe("static");
    await userEvent.selectOptions(screen.getByLabelText("3D effects"), "Automatic");
    expect(localStorage.getItem(QUALITY_KEY)).toBeNull();
  });

  it("ignores a saved level that does not exist", () => {
    setChoice("ultra" as never);
    expect(getChoice()).toBe("auto");
  });

  it("offers no pause where nothing moves, and pauses before the page is painted next time", () => {
    const { container } = render(<MotionButton />);
    expect(container).toBeEmptyDOMElement();
    setMoving(false);
    expect(localStorage.getItem(MOTION_KEY)).toBe("off");
    delete document.documentElement.dataset.motion;
    new Function(motionScript)();
    expect(isMoving()).toBe(false);
  });
});

describe("our own pictures", () => {
  it("has a small file for every name, and one for every category", () => {
    const files = readdirSync("public/images/scenes");
    for (const name of [...ART_NAMES, "opening"]) {
      expect(files).toContain(`${name}.webp`);
      expect(statSync(`public/images/scenes/${name}.webp`).size).toBeLessThan(60_000);
    }
    expect([artFor("ayurveda"), artFor("vitamins-and-minerals"), artFor("coconut-oil"), artFor("something-new")]).toEqual(["mortar", "capsules", "bowl", "stones"]);
  });

  it("keeps product models small enough for a phone", () => {
    for (const file of readdirSync("public/models/products").filter((name) => name.endsWith(".glb"))) expect(statSync(`public/models/products/${file}`).size, file).toBeLessThanOrEqual(2 * 1024 * 1024);
  });
});

const cart = {
  lines: [{ variantId: "v1", sku: "A 1", product: { name: "Whey", slug: "whey" }, name: "1 kg", image: null, quantity: 2, linePaise: 439800, unitPricePaise: 219900, problem: null }],
  totals: { taxIncluded: true, subtotalPaise: 439800 }, ready: true, needsQuote: false,
};

describe("CartDrawer", () => {
  beforeEach(() => {
    path.now = "/";
    peekCart.mockReset();
  });
  const open = async () => {
    render(<CartDrawer className="">Cart</CartDrawer>);
    await userEvent.click(screen.getByRole("link", { name: "Cart" }));
  };

  it("shows the cart with the amounts of the API", async () => {
    peekCart.mockResolvedValue(cart);
    await open();
    const drawer = screen.getByRole("dialog", { name: "Your cart" });
    expect(await within(drawer).findByRole("link", { name: "Whey" })).toHaveAttribute("href", "/products/whey?variant=A%201");
    expect(drawer).toHaveTextContent("quantity 2₹4,398");
    expect(within(drawer).getByRole("link", { name: "Checkout" })).toHaveAttribute("href", "/checkout");
  });

  it("offers no checkout while something in the cart is wrong", async () => {
    peekCart.mockResolvedValue({ ...cart, ready: false });
    await open();
    expect(await screen.findByRole("link", { name: "View or change your cart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Checkout" })).toBeNull();
  });

  it("leads to the cart page when it cannot be shown", async () => {
    peekCart.mockRejectedValue(new Error("offline"));
    await open();
    expect(await screen.findByRole("link", { name: "Open the cart page" })).toHaveAttribute("href", "/cart");
  });

  it("stays a plain link on the checkout page", async () => {
    path.now = "/checkout";
    await open();
    expect(peekCart).not.toHaveBeenCalled();
  });
});

describe("QuickView", () => {
  const price = { mrpPaise: 100_00, pricePaise: 90_00, beforeDiscountPaise: 90_00, taxIncluded: true, taxRateBasisPoints: 500, minQuantity: 1, multiple: 1, breaks: [] };
  const variant = { id: "a", sku: "A", name: "Small", netQuantity: "100 g", price, availability: "IN_STOCK" };

  it("changes price and stock with the option", async () => {
    peekProduct.mockResolvedValue({ slug: "tea", summary: null, brand: { name: "Leaf" }, images: [], variants: [variant, { ...variant, id: "b", sku: "B", name: "Large", price: { ...price, pricePaise: 80_00 }, availability: "OUT_OF_STOCK" }] });
    render(<QuickView slug="tea" name="Tea" />);
    await userEvent.click(screen.getByRole("button", { name: "Quick look: Tea" }));
    const dialog = screen.getByRole("dialog", { name: "Tea" });
    expect(await within(dialog).findByText("₹90")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Add to cart" })).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText("Option"), "Large");
    expect(within(dialog).getByText("₹80")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Add to cart" })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("leads to the product page when it cannot be shown", async () => {
    peekProduct.mockResolvedValue(null);
    render(<QuickView slug="tea" name="Tea" />);
    await userEvent.click(screen.getByRole("button", { name: "Quick look: Tea" }));
    expect(await screen.findByRole("link", { name: "Open the product page" })).toHaveAttribute("href", "/products/tea");
  });
});

describe("Home", () => {
  const empty: HomeData = { products: [], ingredients: [], voices: [], articles: [], brands: [], categories: [] };
  const page = (blocks: unknown[]) => ({ kind: "HOME", path: "/", title: "Home", excerpt: null, cover: null, structuredData: [], blocks }) as unknown as PageContent;

  it("leaves out every section without real data", () => {
    render(<Home page={null} data={empty} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Everyday health, clearly explained.");
    for (const name of [/what customers say/i, /new in the store/i, /names you can look up/i, /worth reading/i, /follow an ingredient/i]) expect(screen.queryByRole("heading", { name })).toBeNull();
  });

  it("takes its opening from the admin panel, and never shows the working title", () => {
    const { rerender } = render(<Home page={page([{ type: "hero", title: "Monsoon care", text: "From the team", linkLabel: "Look", href: "/products", image: null }])} data={empty} preview />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Monsoon care");
    rerender(<Home page={page([])} data={empty} preview />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Everyday health");
  });

  it("shows a picture chosen in the admin panel in place of the jar", () => {
    const image = { id: "1", url: "/monsoon.jpg", alt: "Rain on leaves", width: 800, height: 600 };
    render(<Home page={page([{ type: "hero", title: "Monsoon care", text: null, linkLabel: null, href: null, image }])} data={empty} />);
    expect(screen.getByRole("img", { name: "Rain on leaves" })).toHaveAttribute("src", "/monsoon.jpg");
    expect(screen.queryByText(/The jar is an illustration/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Explore by need" })).toBeNull();
  });

  it("shows ingredients and reviews as they were written, linked to their product", () => {
    render(<Home page={null} data={{ ...empty, ingredients: [{ name: "Ashwagandha root", products: [{ name: "Tablets", slug: "tablets" }] }], voices: [{ id: "1", rating: 2, title: null, text: "Too sweet for me.", authorName: "A. K.", createdAt: "2026-12-01T00:00:00.000Z", product: { name: "Tablets", slug: "tablets" } }] as unknown as HomeData["voices"] }} />);
    expect(screen.getByRole("heading", { name: "Ashwagandha root" })).toBeInTheDocument();
    expect(screen.getByText("Too sweet for me.")).toBeInTheDocument();
    expect(screen.getByText("2 out of 5")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Tablets" }).every((link) => link.getAttribute("href") === "/products/tablets")).toBe(true);
  });
});
