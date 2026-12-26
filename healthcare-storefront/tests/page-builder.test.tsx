import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentPage } from "@/components/content-blocks";
import { LivePreview } from "@/components/live-preview";
import { pageMetadata, type PageContent } from "@/lib/content";
import { outline } from "@/lib/content-outline";
import { pageEntries } from "@/lib/content-seo";
import nextConfig from "../next.config";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh }) }));

type Block = PageContent["blocks"][number];
const image = { id: "i", url: "https://img.test/a.webp", alt: "Oats in a bowl", width: 10, height: 10 };
const none = { linkLabel: null, href: null };
const page = (blocks: Block[], extra: Partial<PageContent> = {}): PageContent => ({
  kind: "ARTICLE", slug: "oats", path: "/articles/oats", title: "About oats", excerpt: "Short", seoTitle: null, seoDescription: null, seoImage: null, canonical: null, noindex: false, structuredData: [],
  cover: null, blocks, publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z", ...extra,
});
const show = (...blocks: Block[]) => render(<ContentPage page={page(blocks)} preview />);

describe("sections of a page", () => {
  it("lists the headings of the page, each leading to its own place", () => {
    show(
      { type: "contents", title: null }, { type: "heading", text: "Why oats?", level: 2 }, { type: "heading", text: "Why oats?", accent: null, level: 3 }, { type: "heading", text: "जई के फायदे", level: 2 },
      { type: "points", title: "Steps", marker: "NUMBER", columns: 1, items: [{ title: "Boil", text: null }] }, { type: "share", title: "Tell others" },
    );
    const links = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Why oats?", "Why oats?", "जई के फायदे", "Steps"]);
    const targets = links.map((link) => link.getAttribute("href")!.slice(1));
    expect(new Set(targets).size).toBe(4);
    for (const id of targets) expect(document.getElementById(id)).not.toBeNull();
  });

  it("never gives two headings the same place", () => {
    const heading = (text: string): Block => ({ type: "heading", text, level: 2 });
    const ids = outline([heading("A"), heading("A"), heading("A 2"), heading("A-2"), heading("!!"), heading("??")]).map((entry) => entry!.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("shows a comparison as a real table that can be scrolled with the keyboard", () => {
    show({ type: "table", title: "Compared", columns: ["", "Oats", "Rice"], rows: [["Protein", "17 g", "7 g"]], highlight: 1, note: "Per 100 g" });
    expect(screen.getByRole("columnheader", { name: "Oats" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Protein" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Compared" })).toHaveAttribute("tabindex", "0");
  });

  it("shows cards, points for and against, questions, a notice and a call to action", () => {
    show(
      { type: "cards", title: "Kinds", columns: 2, items: [{ tag: "New", title: "Rolled", text: "Quick **now**", imageId: "i", image, linkLabel: "See", href: "/products" }] },
      { type: "prosCons", title: null, pros: ["Fibre"], cons: ["Cooking"] },
      { type: "questions", title: "Asked often", items: [{ question: "Raw?", answer: "Yes. [More](/faq)" }] },
      { type: "callout", title: null, text: "May contain gluten", ...none, tone: "WARNING" },
      { type: "action", title: "Buy oats", text: null, linkLabel: "Shop", href: "/products", secondLabel: "Ask", secondHref: "/contact" },
      { type: "split", title: "Side", text: "One\n\nTwo", imageId: "i", image, side: "LEFT", ...none },
      { type: "author", name: "A writer", role: "Dietitian", text: null, imageId: null, image: null },
    );
    expect(screen.getByRole("heading", { level: 3, name: "Rolled" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Pros" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "More" })).toHaveAttribute("href", "/faq");
    expect(screen.getByText("Please note")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask" })).toHaveAttribute("href", "/contact");
    expect(screen.getAllByRole("img", { name: "Oats in a bowl" })).toHaveLength(2);
    expect(screen.getByRole("complementary", { name: "About the author" })).toHaveTextContent("Dietitian");
  });

  it("shares only through plain links to this page", () => {
    show({ type: "share", title: null });
    const links = within(screen.getByRole("region", { name: "Share this page" })).getAllByRole("link");
    expect(links).toHaveLength(5);
    for (const link of links) expect(decodeURIComponent(link.getAttribute("href")!)).toContain("http://localhost:3000/articles/oats");
  });
});

describe("what search engines are told", () => {
  const questions: Block = { type: "questions", title: null, items: [{ question: "Raw?", answer: "**Yes**, [read](/faq)" }] };
  const types = (content: PageContent) => pageEntries(content).map((entry) => entry["@type"]);

  it("describes an article and its questions by itself", () => {
    const entries = pageEntries(page([questions, { type: "author", name: "A writer", role: null, text: null, imageId: null, image: null }]));
    expect(entries.map((entry) => entry["@type"])).toEqual(["BlogPosting", "BreadcrumbList", "FAQPage"]);
    expect(entries[0]).toMatchObject({ headline: "About oats", datePublished: "2026-12-01T00:00:00.000Z", author: { "@type": "Person", name: "A writer" }, mainEntityOfPage: "http://localhost:3000/articles/oats" });
    expect(JSON.stringify(entries[2])).toContain('"text":"Yes, read"');
    expect(types(page([], { kind: "PAGE" }))).toEqual([]);
  });

  it("lets an entry written by staff replace the same kind", () => {
    const own = { "@context": "https://schema.org", "@type": "Article", headline: "Own" };
    expect(types(page([questions], { structuredData: [own] }))).toEqual(["BreadcrumbList", "FAQPage", "Article"]);
    expect(types(page([questions], { structuredData: [{ "@context": "https://schema.org", "@graph": [{ "@type": "FAQPage" }, null] }] }))).toEqual(["BlogPosting", "BreadcrumbList", undefined]);
  });

  it("uses the settings of the page", () => {
    const plain = pageMetadata(page([], { cover: image }));
    expect(plain).toMatchObject({ title: "About oats", description: "Short", alternates: { canonical: "http://localhost:3000/articles/oats" }, openGraph: { type: "article", images: [{ url: image.url }] } });
    expect(plain).not.toHaveProperty("robots");
    const set = pageMetadata(page([], { cover: image, seoImage: { ...image, url: "https://img.test/b.webp" }, canonical: "https://original.example/oats", noindex: true, seoTitle: "Oats" }));
    expect(set).toMatchObject({ title: "Oats", robots: { index: false }, alternates: { canonical: "https://original.example/oats" }, openGraph: { images: [{ url: "https://img.test/b.webp" }] } });
  });
});

describe("the live preview", () => {
  const parent = Object.getOwnPropertyDescriptor(window, "parent")!;
  const toParent = vi.fn();
  beforeEach(() => {
    refresh.mockReset();
    Object.defineProperty(window, "parent", { configurable: true, value: { postMessage: toParent } });
  });
  afterEach(() => {
    Object.defineProperty(window, "parent", parent);
    vi.unstubAllEnvs();
  });
  const say = (origin: string, data: unknown) => fireEvent(window, new MessageEvent("message", { origin, data }));

  it("loads again only when the admin panel asks", () => {
    render(<LivePreview adminOrigin="https://admin.test" />);
    expect(toParent).toHaveBeenCalledWith("healtheasy:ready", "https://admin.test");
    say("https://evil.example", "healtheasy:refresh");
    say("https://admin.test", { html: "<b>" });
    expect(refresh).not.toHaveBeenCalled();
    say("https://admin.test", "healtheasy:refresh");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("stays on the page when a link is clicked, but still jumps within it", () => {
    render(<><LivePreview adminOrigin="https://admin.test" /><a href="https://shop.test/products">Shop</a><a href="#part">Part</a></>);
    expect(fireEvent.click(screen.getByText("Shop"))).toBe(false);
    expect(fireEvent.click(screen.getByText("Part"))).toBe(true);
  });

  it("may be framed only by the admin panel, and no other page may be framed", async () => {
    vi.stubEnv("ADMIN_ORIGIN", "https://admin.test");
    const framed = (path: string) => /frame-ancestors [^;]*/.exec(proxy(new NextRequest(`https://shop.test${path}`)).headers.get("Content-Security-Policy")!)![0];
    expect(["/preview?draft=a", "/", "/previews", "/preview/x"].map(framed)).toEqual(["frame-ancestors https://admin.test", ...Array(3).fill("frame-ancestors 'none'")]);
    const refused = (await nextConfig.headers!()).find(({ headers }) => headers.some(({ key }) => key === "X-Frame-Options"))!;
    const covers = (path: string) => new RegExp(`^${refused.source}$`).test(path);
    expect(["/preview", "/", "/products/a", "/previews"].map(covers)).toEqual([false, true, true, true]);
  });
});
