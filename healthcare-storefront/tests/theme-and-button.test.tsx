import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { THEME_KEY, themeScript } from "@/lib/theme";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("theme", () => {
  it("starts dark, switches to light and remembers the choice", async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(screen.getByRole("button", { name: "Switch to dark mode" })).toBeInTheDocument();
  });

  it("restores a saved light theme before the page is painted", () => {
    localStorage.setItem(THEME_KEY, "light");
    new Function(themeScript)();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("Button", () => {
  it("cannot be pressed twice while loading", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Pay</Button>);
    const button = screen.getByRole("button", { name: "Pay" });
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("does not submit a form unless asked to", () => {
    render(<Button>Open</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
  });
});
