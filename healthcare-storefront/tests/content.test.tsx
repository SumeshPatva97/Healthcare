import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormattedText } from "@/components/formatted-text";
import { SitePopup } from "@/components/site-popup";
import { contentSecurityPolicy } from "@/proxy";

describe("FormattedText", () => {
  it("shows bold words and safe links, and nothing else", () => {
    const { container } = render(<FormattedText text={'Eat **well**. [About us](/about-us) <script>alert(1)</script><img src=x onerror="alert(1)">'} />);
    expect(screen.getByText("well").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "About us" })).toHaveAttribute("href", "/about-us");
    expect(container.querySelector("script, img")).toBeNull();
    expect(container).toHaveTextContent("<script>alert(1)</script>");
  });

  it.each(["javascript:alert", "//evil.example", "/\\evil.example", "http://plain.example", "data:text/html,x"])("never links to %s", (address) => {
    render(<FormattedText text={`[words](${address})`} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("SitePopup", () => {
  beforeEach(() => localStorage.clear());
  const popup = { id: "one", title: "Welcome", text: "Hello", linkLabel: null, href: null };

  it("stays closed once closed, until there is a new one", async () => {
    const { rerender } = render(<SitePopup popup={popup} />);
    await userEvent.click(screen.getByRole("button", { name: "Close notice" }));
    expect(screen.queryByText("Welcome")).toBeNull();
    rerender(<SitePopup popup={{ ...popup, id: "two", title: "News" }} />);
    expect(screen.getByText("News")).toBeInTheDocument();
  });

  it("opens and closes when the browser blocks storage", async () => {
    const blocked = () => { throw new DOMException("Blocked", "SecurityError"); };
    const spies = [vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked), vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked)];
    render(<SitePopup popup={{ ...popup, id: "three" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Close notice" }));
    expect(screen.queryByText("Welcome")).toBeNull();
    spies.forEach((spy) => spy.mockRestore());
  });
});

it("allows images only from this website and the media service", () => {
  expect(contentSecurityPolicy("abc", false, "https://media.example")).toContain("img-src 'self' data: blob: https://media.example;");
});
