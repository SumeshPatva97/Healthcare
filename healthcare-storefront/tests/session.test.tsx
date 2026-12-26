import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { logout } from "@/app/(auth)/actions";
import ErrorPage from "@/app/error";

const { POST, jar, redirect } = vi.hoisted(() => ({ POST: vi.fn(), jar: { getAll: vi.fn(), set: vi.fn() }, redirect: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/api/server", () => ({ api: { POST } }));

beforeEach(() => vi.resetAllMocks());

it.each([
  ["the login had already ended", () => POST.mockResolvedValue({ response: new Response(null, { status: 401 }) })],
  ["the API cannot be reached", () => POST.mockRejectedValue(new Error("ECONNREFUSED"))],
])("logging out removes the login from this browser when %s", async (_why, answer) => {
  answer();
  jar.getAll.mockReturnValue(["__Host-healtheasy_customer", "__Host-healtheasy_customer_csrf", "__Host-healtheasy_cart"].map((name) => ({ name })));
  await logout();
  // Browsers ignore a change to a __Host- cookie that is not marked secure.
  const removed = expect.objectContaining({ maxAge: 0, secure: true, path: "/" });
  expect(jar.set.mock.calls).toEqual([["__Host-healtheasy_customer", "", removed], ["__Host-healtheasy_customer_csrf", "", removed]]);
  expect(redirect).toHaveBeenCalledWith("/login");
});

it("offers another try when a page could not be loaded", async () => {
  const retry = vi.fn();
  render(<ErrorPage retry={retry} />);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalled();
});
