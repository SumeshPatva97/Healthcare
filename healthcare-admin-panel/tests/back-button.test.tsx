import { render, screen } from "@testing-library/react";
import { existsSync, readdirSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { BackButton } from "@/components/back-button";

const place = vi.hoisted(() => ({ path: "/", query: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => place.path, useSearchParams: () => new URLSearchParams(place.query) }));
const open = (path: string, query = "") => {
  Object.assign(place, { path, query });
  return render(<BackButton />);
};
beforeEach(() => void Object.assign(place, { path: "/", query: "" }));

const APP = "src/app/(app)";
/** Every page of the admin panel that has another page above it. */
const below = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .map((file) => `/${file.replaceAll("\\", "/")}`)
  .filter((file) => file.endsWith("/page.tsx"))
  .map((file) => file.replace("/page.tsx", ""))
  .filter((path) => path.split("/").length > 2);
const tabs = ["/content/site", "/pricing/offers", "/stock/batches", "/stock/recalls", "/messages/outbox"];

it.each(below.filter((path) => !tabs.includes(path)))("leads from %s to a list that exists", (path) => {
  open(path);
  const href = screen.getByRole("link", { name: /^Back to / }).getAttribute("href")!;
  expect(path.startsWith(`${href}/`)).toBe(true);
  expect(existsSync(`${APP}${href}/page.tsx`)).toBe(true);
});

it.each(["/", "/orders", "/settings", ...tabs])("is not shown on %s", (path) => {
  open(path);
  expect(screen.queryByRole("link")).toBeNull();
});

it("goes back to the list as it was, with its search and page", () => {
  open("/leads", "q=asha&page=2").unmount();
  open("/leads/42");
  expect(screen.getByRole("link", { name: "Back to Leads" })).toHaveAttribute("href", "/leads?q=asha&page=2");
});
